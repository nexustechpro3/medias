#!/bin/sh
set -e

BGUTIL_PORT=4416
WARP_PROXY_PORT=1080

# Start WARP daemon
echo "[warp] starting warp-svc..."
warp-svc &

# Wait for daemon socket
sleep 3

# Register and connect (first run only — subsequent runs reuse stored config)
warp-cli --accept-tos registration new 2>/dev/null || true
warp-cli --accept-tos mode proxy
warp-cli --accept-tos proxy port ${WARP_PROXY_PORT}
warp-cli --accept-tos connect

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