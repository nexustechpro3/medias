#!/bin/sh
set -e

BGUTIL_PORT=4416
WARP_PROXY_PORT=1080

# Start warp-plus (userspace WARP, no NET_ADMIN needed)
echo "[warp] starting warp-plus..."
warp-plus --socks5 127.0.0.1:${WARP_PROXY_PORT} > /dev/null 2>&1 &

echo "[warp] waiting for SOCKS5 on port ${WARP_PROXY_PORT}..."
until nc -z 127.0.0.1 ${WARP_PROXY_PORT} 2>/dev/null; do sleep 1; done
echo "[warp] ready"

# Start bgutil POT server
if command -v bgutil-pot > /dev/null 2>&1; then
  bgutil-pot server --host 127.0.0.1 --port ${BGUTIL_PORT} &
  echo "[bgutil] waiting for port ${BGUTIL_PORT}..."
  until nc -z 127.0.0.1 ${BGUTIL_PORT} 2>/dev/null; do sleep 1; done
  echo "[bgutil] ready"
else
  echo "[bgutil] not found — skipping"
fi

exec node src/index.js