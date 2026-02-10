/**
 * MonkeyChat Background Service Worker
 *
 * Manages the native messaging port to monkeychat-host and relays
 * messages between the popup UI and the native host process.
 *
 * MV3 service workers can be terminated after ~30s of inactivity.
 * We use a keepalive mechanism to prevent this while Claude is processing.
 */

const HOST_NAME = "com.monkeychat.host";

let port = null;
let keepaliveInterval = null;
let lastResponse = null; // cache last response for popup reconnect

function startKeepalive() {
  stopKeepalive();
  // chrome.runtime.getPlatformInfo is a cheap API call that resets
  // the service worker's idle timer without side effects.
  keepaliveInterval = setInterval(() => {
    chrome.runtime.getPlatformInfo(() => {});
  }, 25000); // every 25s (worker dies at ~30s)
}

function stopKeepalive() {
  if (keepaliveInterval) {
    clearInterval(keepaliveInterval);
    keepaliveInterval = null;
  }
}

function getPort() {
  if (port) return port;

  port = chrome.runtime.connectNative(HOST_NAME);

  port.onMessage.addListener((msg) => {
    // Cache terminal responses so popup can retrieve them on reconnect
    if (msg.type === "pong" || msg.type === "response" || msg.type === "error") {
      lastResponse = { from: "background", ...msg, timestamp: Date.now() };
      stopKeepalive(); // response received, no need to keep alive
    }

    // Forward native host messages to any listening popup/tab
    chrome.runtime.sendMessage({ from: "background", ...msg }).catch(() => {
      // Popup may be closed — that's fine, response is cached in lastResponse
    });
  });

  port.onDisconnect.addListener(() => {
    const err = chrome.runtime.lastError;
    console.error(
      "[MonkeyChat] Native host disconnected:",
      err ? err.message : "unknown reason"
    );
    port = null;
    stopKeepalive();
  });

  return port;
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.from !== "popup") return;

  // Popup asking for cached response (e.g., after being closed and reopened)
  if (msg.type === "get_last_response") {
    sendResponse({ ok: true, lastResponse });
    return;
  }

  try {
    const p = getPort();
    p.postMessage({ type: msg.type, text: msg.text });

    // Start keepalive for prompts (Claude can take a while)
    if (msg.type === "prompt") {
      startKeepalive();
    }

    sendResponse({ ok: true });
  } catch (e) {
    sendResponse({ ok: false, error: e.message });
  }

  return true; // keep channel open for async response
});
