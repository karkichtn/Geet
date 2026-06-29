chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get("settings").then(({ settings }) => {
    if (settings) return;
    chrome.storage.sync.set({
      settings: {
        owner: "",
        repo: "",
        branch: "main",
        pathTemplate: "LeetCode/{id}-{slug}"
      }
    });
    chrome.runtime.openOptionsPage();
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "TEST_CONNECTION") {
    testConnection()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type !== "PUSH_SUBMISSION") return false;

  pushSubmission(message.payload)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));

  return true;
});

async function getSettings() {
  const [{ settings: syncedSettings }, { githubToken }] = await Promise.all([
    chrome.storage.sync.get("settings"),
    chrome.storage.local.get("githubToken")
  ]);
  const settings = { ...syncedSettings, token: githubToken };
  validateSettings(settings);
  return settings;
}

async function testConnection() {
  const settings = await getSettings();
  const repository = await github(settings, "GET", "");

  const refPath = branchRefPath(settings.branch);
  await github(settings, "GET", `/git/ref/${refPath}`);

  return {
    repository: `${repository.full_name}`,
    branch: settings.branch
  };
}

async function pushSubmission(payload) {
  const settings = await getSettings();

  const directory = renderPath(settings.pathTemplate, payload);
  const solutionPath = `${directory}/solution.${payload.extension}`;
  const readmePath = `${directory}/README.md`;
  const refPath = branchRefPath(settings.branch);

  const ref = await github(settings, "GET", `/git/ref/${refPath}`);
  const parentSha = ref.object.sha;
  const parentCommit = await github(settings, "GET", `/git/commits/${parentSha}`);

  const [solutionBlob, readmeBlob] = await Promise.all([
    createBlob(settings, payload.code),
    createBlob(settings, payload.readme)
  ]);

  const tree = await github(settings, "POST", "/git/trees", {
    base_tree: parentCommit.tree.sha,
    tree: [
      {
        path: solutionPath,
        mode: "100644",
        type: "blob",
        sha: solutionBlob.sha
      },
      {
        path: readmePath,
        mode: "100644",
        type: "blob",
        sha: readmeBlob.sha
      }
    ]
  });

  const commit = await github(settings, "POST", "/git/commits", {
    message: `Solve ${payload.id}. ${payload.title} (${payload.language})`,
    tree: tree.sha,
    parents: [parentSha]
  });

  await github(settings, "PATCH", `/git/refs/${refPath}`, {
    sha: commit.sha,
    force: false
  });

  return {
    commitUrl: `https://github.com/${settings.owner}/${settings.repo}/commit/${commit.sha}`
  };
}

function branchRefPath(branch) {
  return `heads/${branch.split("/").map(encodeURIComponent).join("/")}`;
}

function validateSettings(settings) {
  if (!settings?.owner || !settings?.repo || !settings?.branch || !settings?.token) {
    throw new Error("Open the extension settings and complete the GitHub configuration");
  }
}

function renderPath(template, payload) {
  const replacements = {
    id: payload.id,
    slug: payload.slug,
    title: payload.title,
    language: payload.language
  };

  const path = Object.entries(replacements).reduce(
    (value, [key, replacement]) =>
      value.replaceAll(`{${key}}`, sanitizePathPart(replacement)),
    template || "LeetCode/{id}-{slug}"
  );

  return path
    .split("/")
    .map(sanitizePathPart)
    .filter(Boolean)
    .join("/");
}

function sanitizePathPart(value) {
  return String(value || "")
    .trim()
    .replace(/[<>:"\\|?*\u0000-\u001F]/g, "-")
    .replace(/\.\./g, "-")
    .replace(/^\.+|\.+$/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 120);
}

async function createBlob(settings, content) {
  return github(settings, "POST", "/git/blobs", {
    content: toBase64(content),
    encoding: "base64"
  });
}

function toBase64(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

async function github(settings, method, endpoint, body) {
  const response = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(
      settings.repo
    )}${endpoint}`,
    {
      method,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${settings.token}`,
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      body: body ? JSON.stringify(body) : undefined
    }
  );

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const message = data.message || `GitHub API request failed (${response.status})`;
    if (response.status === 401) {
      throw new Error("GitHub rejected the token. Generate a valid token and save it again");
    }
    if (response.status === 403) {
      throw new Error(
        `GitHub denied access: ${message}. Ensure Contents permission is Read and write`
      );
    }
    if (response.status === 404) {
      throw new Error(
        `Repository or branch not found. Check owner, repository, branch, and token access`
      );
    }
    throw new Error(message);
  }

  return response.status === 204 ? {} : response.json();
}
