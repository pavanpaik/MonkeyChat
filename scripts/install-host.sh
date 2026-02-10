#!/usr/bin/env bash
#
# install-host.sh — Register the MonkeyChat native messaging host with Chrome/Chromium.
#
# Usage:
#   ./scripts/install-host.sh                  # auto-detect OS
#   ./scripts/install-host.sh linux            # force Linux paths
#   ./scripts/install-host.sh macos            # force macOS paths
#
# After loading the unpacked extension in Chrome, copy the extension ID
# from chrome://extensions and pass it when prompted (or edit the manifest).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
HOST_SCRIPT="$PROJECT_DIR/native-host/monkeychat-host.sh"
MANIFEST_SRC="$PROJECT_DIR/native-host/com.monkeychat.host.json"
HOST_NAME="com.monkeychat.host"

# --- Detect platform ---
PLATFORM="${1:-}"
if [ -z "$PLATFORM" ]; then
  case "$(uname -s)" in
    Linux*)  PLATFORM="linux"  ;;
    Darwin*) PLATFORM="macos"  ;;
    *)       echo "Unsupported OS: $(uname -s). Pass 'linux' or 'macos' as argument."; exit 1 ;;
  esac
fi

# --- Determine target directory ---
case "$PLATFORM" in
  linux)
    # Chrome
    CHROME_DIR="$HOME/.config/google-chrome/NativeMessagingHosts"
    # Chromium
    CHROMIUM_DIR="$HOME/.config/chromium/NativeMessagingHosts"
    ;;
  macos)
    CHROME_DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
    CHROMIUM_DIR="$HOME/Library/Application Support/Chromium/NativeMessagingHosts"
    ;;
  *)
    echo "Unknown platform: $PLATFORM"; exit 1
    ;;
esac

# --- Prompt for extension ID ---
echo ""
echo "============================================"
echo "  MonkeyChat Native Host Installer"
echo "============================================"
echo ""
echo "Steps:"
echo "  1. Open chrome://extensions"
echo "  2. Enable Developer Mode (top right)"
echo '  3. Click "Load unpacked" and select:'
echo "     $PROJECT_DIR/extension"
echo "  4. Copy the Extension ID shown under MonkeyChat"
echo ""
read -rp "Paste your extension ID: " EXT_ID

if [ -z "$EXT_ID" ]; then
  echo "Error: Extension ID is required."
  exit 1
fi

# --- Make host script executable ---
chmod +x "$HOST_SCRIPT"

# --- Generate manifest with real paths ---
MANIFEST_CONTENT=$(cat <<EOF
{
  "name": "$HOST_NAME",
  "description": "MonkeyChat - Native messaging host bridging Chrome to Claude CLI",
  "path": "$HOST_SCRIPT",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$EXT_ID/"
  ]
}
EOF
)

# --- Install to Chrome and/or Chromium ---
installed=0

for DIR in "$CHROME_DIR" "$CHROMIUM_DIR"; do
  if [ -d "$(dirname "$DIR")" ] || [ -d "$DIR" ]; then
    mkdir -p "$DIR"
    echo "$MANIFEST_CONTENT" > "$DIR/$HOST_NAME.json"
    echo "Installed: $DIR/$HOST_NAME.json"
    installed=1
  fi
done

if [ "$installed" -eq 0 ]; then
  # No Chrome/Chromium dir found — create Chrome dir anyway
  mkdir -p "$CHROME_DIR"
  echo "$MANIFEST_CONTENT" > "$CHROME_DIR/$HOST_NAME.json"
  echo "Installed: $CHROME_DIR/$HOST_NAME.json"
fi

echo ""
echo "Done! Now restart Chrome and click the MonkeyChat extension icon."
echo "Type 'ping' in the popup to test the connection."
