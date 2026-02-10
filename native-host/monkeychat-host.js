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

const { spawn, execSync } = require("child_process");
const path = require("path");

// --- Resolve claude binary path ---
// Chrome launches native hosts with a minimal env that won't have
// the user's shell PATH. We resolve the absolute path at startup.
let claudePath = "claude";
try {
  claudePath = execSync("which claude 2>/dev/null || command -v claude 2>/dev/null", {
    env: {
      ...process.env,
      PATH: [
        process.env.PATH,
        path.join(process.env.HOME || "", ".local", "bin"),
        path.join(process.env.HOME || "", ".npm-global", "bin"),
        "/usr/local/bin",
        "/opt/homebrew/bin",
        path.join(process.env.HOME || "", ".nvm", "versions", "node", "current", "bin"),
      ]
        .filter(Boolean)
        .join(":"),
    },
  })
    .toString()
    .trim();
} catch {
  // Fall through — will fail at spawn time with a clear error
}

// --- Native Messaging I/O helpers ---

// Chrome enforces a 1MB limit on native messaging payloads.
// Reserve some bytes for JSON envelope overhead.
const MAX_PAYLOAD_BYTES = 1024 * 1024 - 512;

function sendMessage(obj) {
  let json = JSON.stringify(obj);

  // If the message exceeds Chrome's 1MB limit, truncate the text field
  if (Buffer.byteLength(json, "utf8") > MAX_PAYLOAD_BYTES && obj.text) {
    const overhead = Buffer.byteLength(JSON.stringify({ ...obj, text: "" }), "utf8");
    const maxText = MAX_PAYLOAD_BYTES - overhead - 100; // extra margin
    let truncated = obj.text;
    while (Buffer.byteLength(truncated, "utf8") > maxText) {
      truncated = truncated.slice(0, Math.floor(truncated.length * 0.9));
    }
    obj.text = truncated + "\n\n[Truncated — response exceeded 1MB native messaging limit]";
    obj.truncated = true;
    json = JSON.stringify(obj);
  }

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

  // Use -p (print mode): non-interactive, single prompt, stdout only
  const child = spawn(claudePath, ["-p", promptText], {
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
