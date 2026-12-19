#!/bin/sh
# Render brand/og/og.html to the docs site's share image (website/public/og.png, 1200x630).
set -e
cd "$(dirname "$0")"
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
"$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=1200,630 --virtual-time-budget=3000 --allow-file-access-from-files \
  --screenshot="$PWD/../../website/public/og.png" "file://$PWD/og.html" 2>/dev/null
file ../../website/public/og.png
