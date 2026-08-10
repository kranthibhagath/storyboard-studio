/*
  ChatGPT Web connector.
  No OpenAI API is used.
  The extension interacts only with the visible ChatGPT webpage.
*/

if (!globalThis.__storyboardStudioConnectorLoaded) {
globalThis.__storyboardStudioConnectorLoaded = true;

const composerSelectors = [
  "#prompt-textarea",
  '[data-testid="prompt-textarea"]',
  'textarea[placeholder]',
  "textarea",
  'div[contenteditable="true"]'
];

const sendButtonSelectors = [
  '[data-testid="send-button"]',
  '[aria-label="Send prompt"]',
  '[aria-label="Send message"]',
  'button[type="submit"]'
];

const assistantSelectors = [
  '[data-message-author-role="assistant"]',
  '[data-testid^="conversation-turn-"] [data-message-author-role="assistant"]'
];

const messageSelectors = [
  '[data-message-author-role="user"]',
  '[data-message-author-role="assistant"]'
];

function firstMatch(selectors, root = document) {
  for (const selector of selectors) {
    const el = root.querySelector(selector);
    if (el) return el;
  }
  return null;
}

function composer() {
  return firstMatch(composerSelectors);
}

function sendButton() {
  for (const selector of sendButtonSelectors) {
    const button = document.querySelector(selector);
    if (isUsableButton(button)) return button;
  }

  return [...document.querySelectorAll("button")].find(b => {
    const s = `${b.getAttribute("aria-label") || ""} ${b.title || ""}`.toLowerCase();
    return /^(send|submit|send prompt|send message)\b/.test(s.trim()) && isUsableButton(b);
  });
}

function isUsableButton(button) {
  return button
    && !button.disabled
    && button.getAttribute("aria-disabled") !== "true"
    && button.offsetParent !== null;
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitForSendButton(timeout = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const button = sendButton();
    if (button) return button;
    await wait(100);
  }
  return null;
}

function selectComposerContents(el) {
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  selection.removeAllRanges();
  selection.addRange(range);
}

function setComposer(text) {
  const el = composer();
  if (!el) return false;

  el.focus();

  if (el.tagName === "TEXTAREA") {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype, "value"
    )?.set;
    if (setter) setter.call(el, text);
    else el.value = text;
    el.dispatchEvent(new Event("input", {bubbles:true}));
    el.dispatchEvent(new Event("change", {bubbles:true}));
  } else {
    selectComposerContents(el);
    document.execCommand("insertText", false, text);
    if ((el.innerText || "").trim() !== text.trim()) {
      el.textContent = text;
    }
    el.dispatchEvent(new InputEvent("input", {
      bubbles:true,
      inputType:"insertText",
      data:text
    }));
    el.dispatchEvent(new Event("change", {bubbles:true}));
  }
  return true;
}

function visibleConversation() {
  const messages = messageSelectors
    .flatMap(selector => [...document.querySelectorAll(selector)])
    .sort((a,b)=>(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_PRECEDING)?1:-1)
    .map(node => {
      const role = node.getAttribute("data-message-author-role") || "message";
      const text = node.innerText?.trim();
      return text ? `${role.toUpperCase()}:\n${text}` : "";
    })
    .filter(Boolean);
  if (messages.length) return messages.join("\n\n");

  const main = document.querySelector("main");
  return (main?.innerText || document.body?.innerText || "").trim();
}

function latestAssistantText() {
  const assistantNodes = assistantSelectors
    .flatMap(selector => [...document.querySelectorAll(selector)]);
  const uniqueAssistantNodes = [...new Set(assistantNodes)];
  const assistantValues = uniqueAssistantNodes.map(x => x.innerText?.trim()).filter(Boolean);
  if (assistantValues.length) return assistantValues.at(-1);

  const articleValues = [...document.querySelectorAll("article")]
    .filter(article => article.querySelector('[data-message-author-role="assistant"]'))
    .map(x => x.innerText?.trim())
    .filter(Boolean);
  return articleValues.at(-1) || "";
}

function assistantImages() {
  const main = document.querySelector("main") || document.body;
  return [...main.querySelectorAll("img")]
    .map((img, index) => ({
      index,
      src: img.currentSrc || img.src || "",
      alt: img.alt || "",
      width: img.naturalWidth || img.width || 0,
      height: img.naturalHeight || img.height || 0
    }))
    .filter(x => x.src && x.width >= 200 && x.height >= 150);
}

async function imageToDataUrl(src) {
  try {
    const response = await fetch(src, {credentials:"include"});
    if (!response.ok) throw new Error("Image fetch failed");
    const blob = await response.blob();
    if (blob.size > 12 * 1024 * 1024) {
      throw new Error("Image is larger than 12 MB");
    }
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (e) {
    return {error: e.message, src};
  }
}

function connectorStatus() {
  return {
    composerFound: !!composer(),
    sendButtonFound: !!sendButton(),
    assistantMessageCount: new Set(assistantSelectors.flatMap(
      selector => [...document.querySelectorAll(selector)]
    )).size,
    url: location.href
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "GET_CONVERSATION") {
    sendResponse({
      ok:true,
      url:location.href,
      title:document.title,
      text:visibleConversation()
    });
    return true;
  }

  if (message?.type === "PUT_PROMPT") {
    sendResponse({
      ok:setComposer(message.prompt || ""),
      reason: composer() ? "" : "ChatGPT composer not found."
    });
    return true;
  }

  if (message?.type === "SUBMIT_PROMPT") {
    waitForSendButton().then(button => {
      if (button) {
        button.click();
        sendResponse({ok:true});
        return;
      }

      const el = composer();
      if (el) {
        el.dispatchEvent(new KeyboardEvent("keydown", {
          key:"Enter",
          code:"Enter",
          bubbles:true
        }));
        sendResponse({ok:true, fallback:true});
        return;
      }

      sendResponse({ok:false, reason:"Send control not found or prompt is still empty."});
    });
    return true;
  }

  if (message?.type === "GET_LATEST_ASSISTANT") {
    sendResponse({ok:true, text:latestAssistantText(), status:connectorStatus()});
    return true;
  }

  if (message?.type === "GET_CONNECTOR_STATUS") {
    sendResponse({ok:true, status:connectorStatus()});
    return true;
  }

  if (message?.type === "LIST_IMAGES") {
    sendResponse({ok:true, images:assistantImages()});
    return true;
  }

  if (message?.type === "CAPTURE_IMAGE") {
    imageToDataUrl(message.src).then(result => {
      sendResponse({
        ok: typeof result === "string",
        dataUrl: typeof result === "string" ? result : null,
        error: typeof result === "object" ? result.error : null
      });
    });
    return true;
  }
});

}
