#!/bin/sh
set -e

BGUTIL_PORT=4416
BGUTIL_SERVER=/opt/bgutil/server
export NODE_OPTIONS="--max-old-space-size=512"

start_bgutil() {
  echo "[bgutil] starting POT server..."
  node ${BGUTIL_SERVER}/build/main.js &
  BGUTIL_PID=$!
  echo "[bgutil] PID=$BGUTIL_PID"
}

watch_bgutil() {
  while true; do
    if ! kill -0 $BGUTIL_PID 2>/dev/null; then
      echo "[bgutil] process died — restarting..."
      start_bgutil
    fi
    sleep 10
  done
}

start_bgutil

echo "[bgutil] waiting for port ${BGUTIL_PORT}..."
until nc -z 127.0.0.1 ${BGUTIL_PORT} 2>/dev/null; do sleep 1; done
echo "[bgutil] ready on port ${BGUTIL_PORT}"

echo "[check] verifying yt-dlp plugin load..."
if yt-dlp -v 2>&1 | grep -qi "Plugin directories"; then
  echo "[check] ✓ yt-dlp plugins loaded"
else
  echo "[check] WARNING: yt-dlp plugin directories not found in verbose output"
fi

watch_bgutil &

exec node src/index.js