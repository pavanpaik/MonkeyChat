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
- **Claude CLI** installed and accessible in your PATH (`claude --print "hello"` should work)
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

1. Restart Chrome (or at least the extension via `chrome://extensions`)
2. Click the MonkeyChat extension icon
3. The popup auto-pings the native host — you should see a green dot and "Pong!"
4. Type a prompt and hit Send to talk to Claude

## Project Structure

```
MonkeyChat/
├── extension/
│   ├── manifest.json      # Chrome extension manifest (v3)
│   ├── background.js      # Service worker — manages native messaging port
│   ├── popup.html          # Chat UI
│   ├── popup.js            # Popup logic
│   └── popup.css           # Styling
├── native-host/
│   ├── monkeychat-host.js  # Node.js native messaging host
│   └── com.monkeychat.host.json  # Host manifest template
├── scripts/
│   └── install-host.sh     # Installer for native host registration
└── package.json
```

## How It Works

1. **Popup** sends a message to the **background service worker**
2. **Background** relays it over a **native messaging port** to `monkeychat-host.js`
3. **Host** spawns `claude --print "<prompt>"` and collects stdout
4. **Host** sends the response back through the native messaging port
5. **Background** forwards it to the **popup**, which renders it

## Troubleshooting

- **"Native host has exited"** — Check that `node` is in your PATH and `monkeychat-host.js` is executable
- **"Specified native messaging host not found"** — Re-run `install-host.sh` and make sure the extension ID matches
- **Claude errors** — Verify `claude --print "test"` works in your terminal
