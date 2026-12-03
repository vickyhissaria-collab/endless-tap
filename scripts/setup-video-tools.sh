#!/bin/bash
set -e
export DEBIAN_FRONTEND=noninteractive
if ! command -v ffmpeg >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq ffmpeg
fi
if ! command -v uv >/dev/null 2>&1; then
  python3 -m pip install -q --break-system-packages uv
fi
export PATH="$HOME/.local/bin:$PATH"
uv tool install -q auto-editor || uv tool upgrade -q auto-editor
uv tool install -q autoclip-mcp || uv tool upgrade -q autoclip-mcp
command -v ffmpeg >/dev/null && command -v auto-editor >/dev/null && command -v autoclip >/dev/null
echo "setup ok"
