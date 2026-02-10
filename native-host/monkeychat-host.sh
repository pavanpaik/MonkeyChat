#!/bin/bash
#
# Wrapper script for monkeychat-host.js
#
# Chrome launches native messaging hosts with a minimal environment.
# This wrapper ensures node can be found by augmenting PATH with
# common install locations before handing off to the JS host.

DIR="$(cd "$(dirname "$0")" && pwd)"

# Build a comprehensive PATH — Chrome's default is often just /usr/bin:/bin
export PATH="${PATH}:/usr/local/bin:/opt/homebrew/bin"
export PATH="${PATH}:${HOME}/.local/bin:${HOME}/.npm-global/bin"

# nvm
if [ -s "${HOME}/.nvm/nvm.sh" ]; then
  export NVM_DIR="${HOME}/.nvm"
  . "${NVM_DIR}/nvm.sh" --no-use 2>/dev/null
  nvm use default --silent 2>/dev/null
elif [ -d "${HOME}/.nvm/versions/node" ]; then
  # nvm installed but nvm.sh slow to source — find node directly
  NODE_DIR=$(ls -d "${HOME}/.nvm/versions/node"/v* 2>/dev/null | sort -V | tail -1)
  [ -n "$NODE_DIR" ] && export PATH="${NODE_DIR}/bin:${PATH}"
fi

# fnm
if [ -d "${HOME}/.local/share/fnm" ]; then
  export PATH="${HOME}/.local/share/fnm:${PATH}"
  eval "$(fnm env --shell bash 2>/dev/null)" 2>/dev/null
fi

# Volta
if [ -d "${HOME}/.volta" ]; then
  export PATH="${HOME}/.volta/bin:${PATH}"
fi

# Verify node exists
if ! command -v node >/dev/null 2>&1; then
  # Last resort: write a native messaging error and exit
  # (4-byte LE length prefix + JSON)
  MSG='{"type":"error","message":"node not found in PATH. Install Node.js or update monkeychat-host.sh with your node path."}'
  LEN=${#MSG}
  printf "\\x$(printf '%02x' $((LEN & 0xFF)))\\x$(printf '%02x' $(((LEN >> 8) & 0xFF)))\\x00\\x00"
  printf '%s' "$MSG"
  exit 1
fi

exec node "${DIR}/monkeychat-host.js"
