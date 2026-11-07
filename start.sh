#!/bin/sh
set -e

BGUTIL_PORT=4416
BGUTIL_SERVER=/opt/bgutil/server
USQUE_PORT=40000
USQUE_CONFIG=/app/usque-config.json
export NODE_OPTIONS="--max-old-space-size=512"
# ─── bgutil ──────────────────────────────────────────────────────────────────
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

# ─── usque / WARP ────────────────────────────────────────────────────────────
start_usque() {
  if [ ! -f "$USQUE_CONFIG" ]; then
    echo "[usque] no config found — registering new WARP account..."
    printf 'y\n' | usque register -c $USQUE_CONFIG
    echo "[usque] enrolling..."
    usque enroll -c $USQUE_CONFIG
  else
    echo "[usque] config exists — enrolling..."
    usque enroll -c $USQUE_CONFIG 2>/dev/null || true
  fi
  echo "[usque] starting WARP SOCKS5 proxy on port ${USQUE_PORT}..."
  usque l4-socks -c $USQUE_CONFIG -b 0.0.0.0 -p $USQUE_PORT &
  USQUE_PID=$!
  echo "[usque] PID=$USQUE_PID"
}

watch_usque() {
  while true; do
    if ! kill -0 $USQUE_PID 2>/dev/null; then
      echo "[usque] process died — restarting..."
      usque enroll -c $USQUE_CONFIG 2>/dev/null || true
      usque l4-socks -c $USQUE_CONFIG -b 0.0.0.0 -p $USQUE_PORT &
      USQUE_PID=$!
      echo "[usque] restarted with PID=$USQUE_PID"
    fi
    sleep 10
  done
}

keepalive_usque() {
  while true; do
    curl -s --max-time 5 -x socks5://127.0.0.1:${USQUE_PORT} https://1.1.1.1/cdn-cgi/trace > /dev/null 2>&1 || true
    sleep 20
  done
}

# ─── start services ──────────────────────────────────────────────────────────
start_bgutil
echo "[bgutil] waiting for port ${BGUTIL_PORT}..."
until nc -z 127.0.0.1 ${BGUTIL_PORT} 2>/dev/null; do sleep 1; done
echo "[bgutil] ready on port ${BGUTIL_PORT}"

start_usque
echo "[usque] waiting for port ${USQUE_PORT}..."
until nc -z 127.0.0.1 ${USQUE_PORT} 2>/dev/null; do sleep 1; done
echo "[usque] ready on port ${USQUE_PORT}"

# ─── verify yt-dlp plugin ────────────────────────────────────────────────────
if yt-dlp -v 2>&1 | grep -qi "Plugin directories"; then
  echo "[check] ✓ yt-dlp plugins loaded"
else
  echo "[check] WARNING: yt-dlp plugin directories not found"
fi

# ─── watchers ────────────────────────────────────────────────────────────────
watch_bgutil &
watch_usque &
keepalive_usque &

exec node src/index.js