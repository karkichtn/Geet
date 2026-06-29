const LANGUAGE_EXTENSIONS = {
  bash: "sh",
  c: "c",
  cpp: "cpp",
  csharp: "cs",
  dart: "dart",
  elixir: "ex",
  erlang: "erl",
  golang: "go",
  java: "java",
  javascript: "js",
  kotlin: "kt",
  mysql: "sql",
  php: "php",
  python: "py",
  python3: "py",
  racket: "rkt",
  ruby: "rb",
  rust: "rs",
  scala: "scala",
  swift: "swift",
  typescript: "ts"
};

window.addEventListener("message", async (event) => {
  if (event.source !== window) return;
  if (event.data?.source !== "leetcode-github-sync") return;

  if (event.data?.event === "status") {
    await setSyncStatus({
      ok: null,
      stage: event.data.status,
      message: event.data.detail,
      timestamp: new Date().toISOString()
    });
    return;
  }

  if (event.data?.event !== "accepted") return;

  const submission = event.data.submission;
  if (!submission?.submissionId || !submission?.slug) return;

  const key = `processed:${submission.submissionId}`;
  const existing = await chrome.storage.local.get(key);
  if (existing[key]) return;

  try {
    await setSyncStatus({
      ok: null,
      stage: "accepted-detected",
      title: submission.slug,
      message: "Accepted submission detected; loading problem details",
      timestamp: new Date().toISOString()
    });
    const problem = await fetchProblem(submission.slug);
    const payload = buildPayload(problem, submission);
    await setSyncStatus({
      ok: null,
      stage: "pushing",
      title: problem.title,
      message: "Problem loaded; pushing commit to GitHub",
      timestamp: new Date().toISOString()
    });
    const result = await chrome.runtime.sendMessage({
      type: "PUSH_SUBMISSION",
      payload
    });

    if (!result?.ok) throw new Error(result?.error || "GitHub sync failed");

    await chrome.storage.local.set({
      [key]: true,
      lastSync: {
        ok: true,
        stage: "complete",
        title: problem.title,
        message: "Solution committed successfully",
        url: result.commitUrl,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    await chrome.storage.local.set({
      lastSync: {
        ok: false,
        stage: "failed",
        title: submission.slug,
        error: error.message,
        timestamp: new Date().toISOString()
      }
    });
  }
});

async function setSyncStatus(lastSync) {
  const { syncEvents = [] } = await chrome.storage.local.get("syncEvents");
  const event = {
    stage: lastSync.stage,
    message: lastSync.message || lastSync.error || "",
    timestamp: lastSync.timestamp
  };
  await chrome.storage.local.set({
    lastSync,
    syncEvents: [event, ...syncEvents].slice(0, 8)
  });
}

window.postMessage(
  { source: "leetcode-github-sync-content", event: "ping" },
  location.origin
);

async function fetchProblem(slug) {
  const response = await fetch("https://leetcode.com/graphql/", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      operationName: "questionData",
      variables: { titleSlug: slug },
      query: `
        query questionData($titleSlug: String!) {
          question(titleSlug: $titleSlug) {
            questionId
            questionFrontendId
            title
            titleSlug
            content
            difficulty
            topicTags { name slug }
          }
        }
      `
    })
  });

  if (!response.ok) {
    throw new Error(`Could not load problem data (${response.status})`);
  }

  const data = await response.json();
  if (!data.data?.question) throw new Error("LeetCode problem data was missing");
  return data.data.question;
}

function buildPayload(problem, submission) {
  const extension = LANGUAGE_EXTENSIONS[submission.language] || "txt";
  const tags = (problem.topicTags || []).map((tag) => tag.name).join(", ");
  const sourceUrl = `https://leetcode.com/problems/${problem.titleSlug}/`;
  const statement = htmlToMarkdown(problem.content || "");

  const readme = [
    `# ${problem.questionFrontendId}. ${problem.title}`,
    "",
    `- Difficulty: ${problem.difficulty}`,
    `- Topics: ${tags || "None"}`,
    `- Source: ${sourceUrl}`,
    "",
    "## Problem",
    "",
    statement,
    "",
    "## Submission",
    "",
    `- Language: ${submission.language}`,
    `- Runtime: ${submission.runtime || "Not reported"}`,
    `- Memory: ${submission.memory || "Not reported"}`,
    `- Submission ID: ${submission.submissionId}`,
    ""
  ].join("\n");

  return {
    id: problem.questionFrontendId || submission.questionId,
    slug: problem.titleSlug,
    title: problem.title,
    language: submission.language,
    extension,
    code: submission.code,
    readme,
    sourceUrl,
    submissionId: submission.submissionId
  };
}

function htmlToMarkdown(html) {
  const documentNode = new DOMParser().parseFromString(html, "text/html");

  const render = (node, depth = 0) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent.replace(/\s+/g, " ");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";

    const content = [...node.childNodes].map((child) => render(child, depth)).join("");
    const tag = node.tagName.toLowerCase();

    if (tag === "br") return "\n";
    if (tag === "p") return `${content.trim()}\n\n`;
    if (/^h[1-6]$/.test(tag)) {
      return `${"#".repeat(Number(tag[1]) + 1)} ${content.trim()}\n\n`;
    }
    if (tag === "strong" || tag === "b") return `**${content.trim()}**`;
    if (tag === "em" || tag === "i") return `*${content.trim()}*`;
    if (tag === "code" && node.parentElement?.tagName.toLowerCase() !== "pre") {
      return `\`${node.textContent}\``;
    }
    if (tag === "pre") return `\n\`\`\`\n${node.textContent.trim()}\n\`\`\`\n\n`;
    if (tag === "li") {
      const marker = node.parentElement?.tagName.toLowerCase() === "ol" ? "1." : "-";
      return `${"  ".repeat(depth)}${marker} ${content.trim()}\n`;
    }
    if (tag === "ul" || tag === "ol") {
      return `\n${[...node.childNodes].map((child) => render(child, depth + 1)).join("")}\n`;
    }
    if (tag === "a") return `[${content.trim()}](${node.getAttribute("href") || ""})`;
    if (tag === "img") {
      return `![${node.getAttribute("alt") || ""}](${node.getAttribute("src") || ""})`;
    }
    if (tag === "blockquote") return `> ${content.trim().replace(/\n/g, "\n> ")}\n\n`;
    if (tag === "hr") return "\n---\n\n";
    return content;
  };

  return render(documentNode.body)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
