#!/bin/sh
set -e

BGUTIL_PORT=4416
WARP_PROXY_PORT=1080

echo "[warp] starting warp-svc..."
warp-svc > /dev/null 2>&1 &

sleep 3

warp-cli --accept-tos registration new 2>/dev/null || true
warp-cli --accept-tos mode proxy
warp-cli --accept-tos proxy port ${WARP_PROXY_PORT}
warp-cli --accept-tos connect

echo "[warp] waiting for SOCKS5 on port ${WARP_PROXY_PORT}..."
until nc -z 127.0.0.1 ${WARP_PROXY_PORT} 2>/dev/null; do sleep 1; done
echo "[warp] ready"

if command -v bgutil-pot > /dev/null 2>&1; then
  bgutil-pot server --host 127.0.0.1 --port ${BGUTIL_PORT} &
  echo "[bgutil] waiting for port ${BGUTIL_PORT}..."
  until nc -z 127.0.0.1 ${BGUTIL_PORT} 2>/dev/null; do sleep 1; done
  echo "[bgutil] ready"
else
  echo "[bgutil] not found — skipping"
fi

exec node src/index.js