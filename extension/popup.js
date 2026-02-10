/**
 * MonkeyChat Popup
 *
 * Minimal chat UI that sends prompts to background service worker,
 * which relays them to the native host → Claude CLI.
 */

const log = document.getElementById("log");
const input = document.getElementById("prompt-input");
const sendBtn = document.getElementById("send-btn");
const statusDot = document.getElementById("status-dot");

let waiting = false;

function addMessage(text, cls) {
  const div = document.createElement("div");
  div.className = "msg " + cls;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function setStatus(state) {
  statusDot.className = "";
  statusDot.id = "status-dot";
  if (state === "connected") {
    statusDot.classList.add("connected");
    statusDot.title = "Connected";
  } else if (state === "error") {
    statusDot.classList.add("error");
    statusDot.title = "Error";
  } else {
    statusDot.title = "Disconnected";
  }
}

function setWaiting(on) {
  waiting = on;
  sendBtn.disabled = on;
  sendBtn.textContent = on ? "..." : "Send";
}

// Listen for messages from background
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.from !== "background") return;

  switch (msg.type) {
    case "pong":
      setStatus("connected");
      addMessage(`Pong! Host v${msg.version}`, "system");
      setWaiting(false);
      break;

    case "response":
      setStatus("connected");
      addMessage(msg.text, "assistant");
      setWaiting(false);
      break;

    case "status":
      addMessage(`[${msg.status}]`, "system");
      break;

    case "error":
      setStatus("error");
      addMessage(`Error: ${msg.message}`, "error");
      setWaiting(false);
      break;

    default:
      addMessage(JSON.stringify(msg), "system");
      setWaiting(false);
  }
});

function sendToBackground(type, text) {
  chrome.runtime.sendMessage({ from: "popup", type, text }, (resp) => {
    if (chrome.runtime.lastError) {
      setStatus("error");
      addMessage("Extension error: " + chrome.runtime.lastError.message, "error");
      setWaiting(false);
    } else if (resp && !resp.ok) {
      setStatus("error");
      addMessage("Send failed: " + resp.error, "error");
      setWaiting(false);
    }
  });
}

// Send prompt
function handleSend() {
  const text = input.value.trim();
  if (!text || waiting) return;

  if (text.toLowerCase() === "ping") {
    addMessage("ping", "user");
    setWaiting(true);
    sendToBackground("ping");
  } else {
    addMessage(text, "user");
    setWaiting(true);
    sendToBackground("prompt", text);
  }

  input.value = "";
  input.focus();
}

sendBtn.addEventListener("click", handleSend);
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleSend();
});

// On popup open: check for cached response first, then ping
chrome.runtime.sendMessage(
  { from: "popup", type: "get_last_response" },
  (resp) => {
    if (chrome.runtime.lastError) {
      // Background not ready — just ping
    } else if (resp && resp.ok && resp.lastResponse) {
      const cached = resp.lastResponse;
      // Show cached response if it's less than 2 minutes old
      if (Date.now() - cached.timestamp < 120000) {
        addMessage("[Restored from previous response]", "system");
        if (cached.type === "response") {
          setStatus("connected");
          addMessage(cached.text, "assistant");
        } else if (cached.type === "error") {
          setStatus("error");
          addMessage("Error: " + cached.message, "error");
        }
      }
    }

    // Always ping to verify current connection
    setWaiting(true);
    addMessage("Pinging native host...", "system");
    sendToBackground("ping");
  }
);
