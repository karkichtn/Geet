(() => {
  if (window.__leetcodeGitHubSyncInstalled) return;
  window.__leetcodeGitHubSyncInstalled = true;

  let latestSubmission = loadPendingSubmission();

  function loadPendingSubmission() {
    try {
      return JSON.parse(sessionStorage.getItem("leetcode-github-sync:pending"));
    } catch {
      return null;
    }
  }

  function savePendingSubmission(submission) {
    latestSubmission = submission;
    try {
      sessionStorage.setItem(
        "leetcode-github-sync:pending",
        JSON.stringify(submission)
      );
    } catch {
      // Continue without persistence if session storage is unavailable.
    }
  }

  function clearPendingSubmission() {
    latestSubmission = null;
    try {
      sessionStorage.removeItem("leetcode-github-sync:pending");
    } catch {
      // Nothing else to clean up.
    }
  }

  const slugFromLocation = () => {
    const match = location.pathname.match(/^\/problems\/([^/]+)/);
    return match ? match[1] : null;
  };

  const emit = (detail) => {
    window.postMessage(
      { source: "leetcode-github-sync", ...detail },
      location.origin
    );
  };

  const debug = (stage, detail) => {
    emit({ event: "status", status: stage, detail });
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    if (event.data?.source !== "leetcode-github-sync-content") return;
    if (event.data?.event !== "ping") return;
    emit({
      event: "status",
      status: "listener-ready",
      detail: "LeetCode submission listener is active"
    });
  });

  const rememberSubmission = (url, body, response) => {
    try {
      const payload = typeof body === "string" ? JSON.parse(body) : body;
      if (!payload?.typed_code) return;
      if (!String(url).includes("submit") && !payload.question_id) return;

      savePendingSubmission({
        slug: slugFromLocation(),
        code: payload.typed_code,
        language: payload.lang || "text",
        questionId: String(payload.question_id || ""),
        submissionId: String(response?.submission_id || ""),
        submittedAt: new Date().toISOString()
      });
      acceptedTextSeen = false;
      debug(
        "submission-detected",
        `Captured code for submission ${response?.submission_id || "(pending ID)"}`
      );
    } catch {
      // Ignore non-JSON requests.
    }
  };

  const acceptedStatus = (value, depth = 0) => {
    if (!value || depth > 3) return false;
    if (typeof value === "string") return value.toLowerCase() === "accepted";
    if (typeof value !== "object") return false;

    if (
      value.status_code === 10 ||
      value.statusCode === 10 ||
      value.status_msg?.toLowerCase?.() === "accepted" ||
      value.statusDisplay?.toLowerCase?.() === "accepted"
    ) {
      return true;
    }

    return Object.values(value).some((item) => acceptedStatus(item, depth + 1));
  };

  const inspectResult = (url, response) => {
    if (!latestSubmission || !acceptedStatus(response)) return;
    const urlText = String(url);
    if (
      !urlText.includes("submission") &&
      !urlText.includes("check") &&
      !urlText.includes("submit")
    ) {
      return;
    }

    const idMatch = urlText.match(/\/submissions\/detail\/(\d+)/);
    const submissionId = String(
      response.submission_id ||
        response.submissionId ||
        idMatch?.[1] ||
        latestSubmission.submissionId ||
        `accepted-${Date.now()}`
    );

    debug("accepted-detected", `Accepted result detected for ${submissionId}`);
    emit({
      event: "accepted",
      submission: {
        ...latestSubmission,
        submissionId,
        runtime: response.status_runtime || "",
        memory: response.status_memory || ""
      }
    });

    clearPendingSubmission();
  };

  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const request = args[0];
    const init = args[1] || {};
    const url =
      typeof request === "string" ? request : request?.url || String(request);
    const bodyPromise = init.body
      ? Promise.resolve(init.body)
      : request instanceof Request
        ? request.clone().text().catch(() => null)
        : Promise.resolve(null);
    const response = await originalFetch.apply(this, args);

    try {
      const [data, body] = await Promise.all([
        response.clone().json(),
        bodyPromise
      ]);
      rememberSubmission(url, body, data);
      inspectResult(url, data);
    } catch {
      // The request is unrelated or did not return JSON.
    }

    return response;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__lcSyncUrl = String(url);
    return originalOpen.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const url = this.__lcSyncUrl || "";
    this.addEventListener("load", () => {
      try {
        const data = JSON.parse(this.responseText);
        rememberSubmission(url, body, data);
        inspectResult(url, data);
      } catch {
        // The request is unrelated or did not return JSON.
      }
    });
    return originalSend.call(this, body);
  };

  let acceptedTextSeen = false;
  const inspectPageForAcceptedResult = () => {
    if (!latestSubmission || acceptedTextSeen) return;
    const candidates = document.querySelectorAll(
      '[data-e2e-locator*="submission"], [class*="result"], [class*="status"], [role="dialog"]'
    );
    const hasAccepted = [...candidates].some(
      (node) => node.textContent?.trim() === "Accepted" ||
        /\bAccepted\b/.test(node.textContent || "")
    );
    if (!hasAccepted) return;

    acceptedTextSeen = true;
    const submissionId =
      latestSubmission.submissionId || `accepted-${Date.now()}`;
    debug("accepted-detected", "Accepted result detected on the page");
    emit({
      event: "accepted",
      submission: { ...latestSubmission, submissionId }
    });
    clearPendingSubmission();
  };

  const startPageObserver = () => {
    if (!document.documentElement) {
      requestAnimationFrame(startPageObserver);
      return;
    }
    new MutationObserver(inspectPageForAcceptedResult).observe(
      document.documentElement,
      {
        childList: true,
        subtree: true,
        characterData: true
      }
    );
  };
  startPageObserver();

  debug("listener-ready", "LeetCode submission listener is active");
})();
