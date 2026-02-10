#!/usr/bin/env node

/**
 * MonkeyChat Native Messaging Host
 *
 * Bridges Chrome's Native Messaging protocol to the Claude CLI.
 *
 * Protocol: Chrome sends/receives length-prefixed JSON over stdin/stdout.
 *   - 4-byte little-endian uint32 length prefix
 *   - followed by UTF-8 JSON payload of that length
 *
 * Messages from extension:
 *   { type: "ping" }                         → connectivity check
 *   { type: "prompt", text: "..." }          → send prompt to Claude CLI
 *
 * Messages to extension:
 *   { type: "pong", version: "0.1.0" }       → ping response
 *   { type: "response", text: "..." }         → Claude CLI output
 *   { type: "error", message: "..." }         → error details
 *   { type: "status", status: "..." }         → lifecycle updates
 */

const { spawn } = require("child_process");

// --- Native Messaging I/O helpers ---

function sendMessage(obj) {
  const json = JSON.stringify(obj);
  const buf = Buffer.alloc(4 + Buffer.byteLength(json, "utf8"));
  buf.writeUInt32LE(Buffer.byteLength(json, "utf8"), 0);
  buf.write(json, 4, "utf8");
  process.stdout.write(buf);
}

function readMessage(callback) {
  let pendingBuf = Buffer.alloc(0);

  process.stdin.on("data", (chunk) => {
    pendingBuf = Buffer.concat([pendingBuf, chunk]);

    while (pendingBuf.length >= 4) {
      const msgLen = pendingBuf.readUInt32LE(0);

      // Guard against absurdly large messages (10 MB)
      if (msgLen > 10 * 1024 * 1024) {
        sendMessage({ type: "error", message: "Message too large" });
        process.exit(1);
      }

      if (pendingBuf.length < 4 + msgLen) break; // wait for more data

      const json = pendingBuf.slice(4, 4 + msgLen).toString("utf8");
      pendingBuf = pendingBuf.slice(4 + msgLen);

      try {
        callback(JSON.parse(json));
      } catch (e) {
        sendMessage({ type: "error", message: "Invalid JSON: " + e.message });
      }
    }
  });
}

// --- Claude CLI interaction ---

function runClaude(promptText) {
  sendMessage({ type: "status", status: "spawning_claude" });

  // Use --print flag for non-interactive single-prompt mode
  const child = spawn("claude", ["--print", promptText], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env },
  });

  let stdout = "";
  let stderr = "";

  child.stdout.on("data", (data) => {
    stdout += data.toString();
  });

  child.stderr.on("data", (data) => {
    stderr += data.toString();
  });

  child.on("error", (err) => {
    sendMessage({
      type: "error",
      message: "Failed to spawn claude: " + err.message,
    });
  });

  child.on("close", (code) => {
    if (code === 0) {
      sendMessage({ type: "response", text: stdout.trim() });
    } else {
      sendMessage({
        type: "error",
        message: `claude exited with code ${code}: ${stderr.trim() || stdout.trim()}`,
      });
    }
  });
}

// --- Main message handler ---

readMessage((msg) => {
  switch (msg.type) {
    case "ping":
      sendMessage({ type: "pong", version: "0.1.0" });
      break;

    case "prompt":
      if (!msg.text || typeof msg.text !== "string") {
        sendMessage({ type: "error", message: "Missing or invalid 'text' field" });
        return;
      }
      runClaude(msg.text);
      break;

    default:
      sendMessage({ type: "error", message: `Unknown message type: ${msg.type}` });
  }
});

// Keep alive until stdin closes
process.stdin.on("end", () => process.exit(0));
process.stdin.resume();
