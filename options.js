const form = document.querySelector("#settings-form");
const status = document.querySelector("#status");
const testButton = document.querySelector("#test-connection");
const syncedFields = ["owner", "repo", "branch", "pathTemplate"];

Promise.all([
  chrome.storage.sync.get("settings"),
  chrome.storage.local.get("githubToken")
]).then(([{ settings = {} }, { githubToken = "" }]) => {
  for (const field of syncedFields) {
    document.querySelector(`#${field}`).value = settings[field] || "";
  }
  document.querySelector("#token").value = githubToken;
  if (!document.querySelector("#branch").value) {
    document.querySelector("#branch").value = "main";
  }
  if (!document.querySelector("#pathTemplate").value) {
    document.querySelector("#pathTemplate").value = "LeetCode/{id}-{slug}";
  }
});

async function saveSettings() {
  const settings = Object.fromEntries(
    syncedFields.map((field) => [
      field,
      document.querySelector(`#${field}`).value.trim()
    ])
  );
  const githubToken = document.querySelector("#token").value.trim();

  await Promise.all([
    chrome.storage.sync.set({ settings }),
    chrome.storage.local.set({ githubToken })
  ]);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await saveSettings();
  status.textContent = "Saved";
  setTimeout(() => {
    status.textContent = "";
  }, 2000);
});

testButton.addEventListener("click", async () => {
  status.textContent = "Testing…";
  status.classList.remove("error");
  await saveSettings();
  const result = await chrome.runtime.sendMessage({ type: "TEST_CONNECTION" });

  if (result?.ok) {
    status.textContent = `Connected to ${result.repository} (${result.branch})`;
    return;
  }

  status.textContent = result?.error || "Connection test failed";
  status.classList.add("error");
});
