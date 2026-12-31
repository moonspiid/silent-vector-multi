#!/bin/sh
# SILENT VECTOR - local network server (macOS / Linux)
cd "$(dirname "$0")" || exit 1
exec python3 tools/net-server.py "${1:-12000}"
