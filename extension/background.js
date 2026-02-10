/**
 * MonkeyChat Background Service Worker
 *
 * Manages the native messaging port to monkeychat-host and relays
 * messages between the popup UI and the native host process.
 */

const HOST_NAME = "com.monkeychat.host";

let port = null;

function getPort() {
  if (port) return port;

  port = chrome.runtime.connectNative(HOST_NAME);

  port.onMessage.addListener((msg) => {
    // Forward native host messages to any listening popup/tab
    chrome.runtime.sendMessage({ from: "background", ...msg }).catch(() => {
      // Popup may be closed — that's fine, ignore
    });
  });

  port.onDisconnect.addListener(() => {
    const err = chrome.runtime.lastError;
    console.error(
      "[MonkeyChat] Native host disconnected:",
      err ? err.message : "unknown reason"
    );
    port = null;
  });

  return port;
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.from === "popup") {
    try {
      const p = getPort();
      p.postMessage({ type: msg.type, text: msg.text });
      sendResponse({ ok: true });
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
  }
  return true; // keep channel open for async response
});
