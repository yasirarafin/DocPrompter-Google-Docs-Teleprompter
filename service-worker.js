chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id && tab.url && tab.url.includes("docs.google.com/document/d/")) {
    try {
      await chrome.tabs.sendMessage(tab.id, { command: "TOGGLE_PROMPTER" });
    } catch (err) {
      console.warn("DocPrompter: Could not dispatch message to content script.", err);
    }
  }
});
