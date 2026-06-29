const statusNode = document.querySelector("#sync-status");

chrome.storage.local.get("lastSync").then(({ lastSync }) => {
  if (!lastSync) return;

  const time = new Date(lastSync.timestamp).toLocaleString();
  if (lastSync.ok) {
    statusNode.innerHTML = "";
    const text = document.createElement("span");
    text.textContent = `Last synced: ${lastSync.title} at ${time}. `;
    const link = document.createElement("a");
    link.href = lastSync.url;
    link.target = "_blank";
    link.textContent = "View commit";
    statusNode.append(text, link);
  } else if (lastSync.ok === false) {
    statusNode.textContent = `Last sync failed at ${time}: ${lastSync.error}`;
    statusNode.classList.add("error");
  } else {
    statusNode.textContent = `${lastSync.message || lastSync.stage} (${time})`;
  }
});

chrome.storage.local.get("syncEvents").then(({ syncEvents = [] }) => {
  const eventsNode = document.querySelector("#events");
  if (!syncEvents.length) {
    const item = document.createElement("li");
    item.textContent = "No events recorded. Reload the LeetCode tab.";
    eventsNode.append(item);
    return;
  }

  for (const event of syncEvents) {
    const item = document.createElement("li");
    const time = new Date(event.timestamp).toLocaleTimeString();
    item.textContent = `${time} — ${event.stage}: ${event.message}`;
    eventsNode.append(item);
  }
});

document.querySelector("#settings").addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});
