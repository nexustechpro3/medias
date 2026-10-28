#!/bin/sh
set -e

BGUTIL_PORT=4416

echo "[warp] starting warp-plus..."
warp-plus > /dev/null 2>&1 &

echo "[warp] waiting for SOCKS5 on port 8086..."
until nc -z 127.0.0.1 8086 2>/dev/null; do sleep 1; done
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