chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("studio.html") });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "OPEN_CHATGPT") {
    chrome.tabs.create({ url: "https://chatgpt.com/" }, tab => {
      sendResponse({ok:true, tabId:tab.id});
    });
    return true;
  }

  if (message?.type === "DOWNLOAD_IMAGE") {
    chrome.downloads.download({
      url: message.url,
      filename: message.filename || "storyboard-image.png",
      saveAs: true
    }, id => {
      sendResponse({ok: !!id, downloadId: id});
    });
    return true;
  }
});