#!/bin/sh
set -e

BGUTIL_PORT=4416
BGUTIL_SERVER=/opt/bgutil/server

# ─── bgutil POT server (Node.js v2.0.2) ─────
echo "[bgutil] starting POT server..."
node ${BGUTIL_SERVER}/build/main.js &

echo "[bgutil] waiting for port ${BGUTIL_PORT}..."
until nc -z 127.0.0.1 ${BGUTIL_PORT} 2>/dev/null; do sleep 1; done
echo "[bgutil] ready on port ${BGUTIL_PORT}"

exec node src/index.js