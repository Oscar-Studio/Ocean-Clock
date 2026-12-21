#!/bin/zsh
# Double-click on macOS to serve the prebuilt app on the loopback interface.
cd -- "${0:A:h}" || exit 1
exec python3 scripts/serve.py
