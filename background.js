chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'generate-flowchart',
    title: 'Generate Flowchart',
    contexts: ['selection']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'generate-flowchart') {
    const code = info.selectionText;
    chrome.storage.local.set({ pendingCode: code }, () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
    });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'open-flowchart') {
    chrome.storage.local.set({ pendingCode: msg.code }, () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
    });
  }
});
