#!/usr/bin/env node

/**
 * test-host.js — Standalone test for the native messaging host.
 *
 * Simulates Chrome's native messaging protocol by sending length-prefixed
 * JSON to the host's stdin and reading responses from its stdout.
 *
 * Usage:
 *   node scripts/test-host.js              # sends a ping
 *   node scripts/test-host.js "hello"      # sends a prompt
 */

const { spawn } = require("child_process");
const path = require("path");

const hostPath = path.join(__dirname, "..", "native-host", "monkeychat-host.js");
const prompt = process.argv[2];

console.log("--- MonkeyChat Host Test ---");
console.log(`Host: ${hostPath}`);
console.log(`Mode: ${prompt ? `prompt "${prompt}"` : "ping"}\n`);

const child = spawn("node", [hostPath], {
  stdio: ["pipe", "pipe", "pipe"],
});

// --- Send a native-messaging-formatted message ---
function sendNativeMessage(obj) {
  const json = JSON.stringify(obj);
  const header = Buffer.alloc(4);
  header.writeUInt32LE(Buffer.byteLength(json, "utf8"), 0);
  child.stdin.write(header);
  child.stdin.write(json, "utf8");
}

// --- Read native-messaging-formatted responses ---
let buf = Buffer.alloc(0);
child.stdout.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);

  while (buf.length >= 4) {
    const len = buf.readUInt32LE(0);
    if (buf.length < 4 + len) break;

    const json = buf.slice(4, 4 + len).toString("utf8");
    buf = buf.slice(4 + len);

    try {
      const msg = JSON.parse(json);
      console.log("RECV:", JSON.stringify(msg, null, 2));

      // Exit after receiving a terminal response
      if (msg.type === "pong" || msg.type === "response" || msg.type === "error") {
        console.log("\n--- Test passed ---");
        child.stdin.end();
      }
    } catch (e) {
      console.error("Failed to parse response:", json);
    }
  }
});

child.stderr.on("data", (data) => {
  console.error("STDERR:", data.toString());
});

child.on("close", (code) => {
  console.log(`Host exited with code ${code}`);
  process.exit(code === 0 ? 0 : 1);
});

// Send the test message
if (prompt) {
  sendNativeMessage({ type: "prompt", text: prompt });
} else {
  sendNativeMessage({ type: "ping" });
}

// Timeout after 60 seconds
setTimeout(() => {
  console.error("\nTimeout — host did not respond within 60s");
  child.kill();
  process.exit(1);
}, 60000);
