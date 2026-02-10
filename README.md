# MonkeyChat

**Proof of concept**: Chrome extension that talks to the local Claude CLI via Native Messaging.

```
Chrome Extension popup
       ↕  chrome.runtime.sendMessage
Background Service Worker
       ↕  chrome.runtime.connectNative
Native Messaging Host (Node.js)
       ↕  child_process.spawn
Claude CLI (local)
```

## Prerequisites

- **Node.js** (v18+)
- **Claude CLI** installed and accessible (`claude -p "hello"` should work)
- **Chrome** or **Chromium**

## Setup

### 1. Load the extension

1. Open `chrome://extensions`
2. Enable **Developer Mode** (top-right toggle)
3. Click **Load unpacked** → select the `extension/` directory
4. Note the **Extension ID** shown on the card

### 2. Register the native messaging host

```bash
bash scripts/install-host.sh
```

The script will:
- Ask for your extension ID
- Generate the native messaging host manifest with correct absolute paths
- Install it to Chrome/Chromium's `NativeMessagingHosts` directory

### 3. Test it

**Without Chrome** (validate the native messaging protocol):

```bash
npm run test:ping                # protocol-level ping/pong
npm run test:prompt              # sends a prompt to Claude CLI
```

**With Chrome** (full end-to-end):

1. Restart Chrome (or reload the extension via `chrome://extensions`)
2. Click the MonkeyChat extension icon
3. The popup auto-pings the native host — you should see a green dot and "Pong!"
4. Type a prompt and hit Send to talk to Claude

## Project Structure

```
MonkeyChat/
├── extension/
│   ├── manifest.json       # Chrome extension manifest (v3)
│   ├── background.js       # Service worker — manages native messaging port
│   ├── popup.html          # Chat UI
│   ├── popup.js            # Popup logic
│   └── popup.css           # Styling
├── native-host/
│   ├── monkeychat-host.js  # Node.js native messaging host
│   └── com.monkeychat.host.json  # Host manifest template
├── scripts/
│   ├── install-host.sh     # Installer for native host registration
│   └── test-host.js        # Standalone host test (no Chrome needed)
└── package.json
```

## How It Works

1. **Popup** sends a message to the **background service worker**
2. **Background** relays it over a **native messaging port** to `monkeychat-host.js`
3. **Host** resolves the `claude` binary path (searching common install locations since Chrome uses a minimal env) and spawns `claude -p "<prompt>"`
4. **Host** sends the response back through the native messaging port (4-byte LE length prefix + JSON)
5. **Background** forwards it to the **popup**, which renders it

## Troubleshooting

- **"Native host has exited"** — Check that `node` is in your PATH and `monkeychat-host.js` is executable (`chmod +x`)
- **"Specified native messaging host not found"** — Re-run `install-host.sh` and verify the extension ID matches
- **"Failed to spawn claude"** — The host couldn't find `claude` in PATH. Run `which claude` in your terminal and verify the path is covered by the host's search locations in `monkeychat-host.js`
- **Claude errors** — Verify `claude -p "test"` works in your terminal
- **Service worker timeout** — MV3 service workers can terminate after ~30s of inactivity. Long Claude responses may get dropped. This is a known MV3 limitation addressed in future iterations.
