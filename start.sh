#!/bin/sh
set -e

BGUTIL_PORT=4416
BGUTIL_SERVER=/opt/bgutil/server
USQUE_PORT=40000
USQUE_HTTP_PORT=40001
USQUE_CONFIG=/app/usque-config.json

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

start_usque() {
  if [ ! -f "$USQUE_CONFIG" ]; then
    echo "[usque] no config found — registering new WARP account..."
    printf 'y\n' | usque register -c $USQUE_CONFIG
  fi
  echo "[usque] enrolling..."
  usque enroll -c $USQUE_CONFIG 2>/dev/null || true
  echo "[usque] starting L4 SOCKS5 proxy on port ${USQUE_PORT}..."
  usque l4-socks -c $USQUE_CONFIG -b 0.0.0.0 -p $USQUE_PORT &
  USQUE_PID=$!
  echo "[usque] PID=$USQUE_PID"
  usque l4-http-proxy -c $USQUE_CONFIG -b 127.0.0.1 -p $USQUE_HTTP_PORT &
  USQUE_HTTP_PID=$!
  echo "[usque] HTTP proxy PID=$USQUE_HTTP_PID"
}

watch_usque() {
  while true; do
    if ! kill -0 $USQUE_PID 2>/dev/null; then
      echo "[usque] socks process died — restarting..."
      usque enroll -c $USQUE_CONFIG 2>/dev/null || true
      usque l4-socks -c $USQUE_CONFIG -b 0.0.0.0 -p $USQUE_PORT &
      USQUE_PID=$!
      echo "[usque] socks restarted PID=$USQUE_PID"
    fi
    if ! kill -0 $USQUE_HTTP_PID 2>/dev/null; then
      echo "[usque] http proxy died — restarting..."
      usque l4-http-proxy -c $USQUE_CONFIG -b 127.0.0.1 -p $USQUE_HTTP_PORT &
      USQUE_HTTP_PID=$!
      echo "[usque] http proxy restarted PID=$USQUE_HTTP_PID"
    fi
    sleep 10
  done
}

keepalive_usque() {
  while true; do
    sleep 15
    curl -s --max-time 5 -x socks5://127.0.0.1:${USQUE_PORT} https://1.1.1.1/cdn-cgi/trace > /dev/null 2>&1 || true
    curl -s --max-time 5 -x http://127.0.0.1:${USQUE_HTTP_PORT} https://1.1.1.1/cdn-cgi/trace > /dev/null 2>&1 || true
  done
}

start_bgutil
echo "[bgutil] waiting for port ${BGUTIL_PORT}..."
until nc -z 127.0.0.1 ${BGUTIL_PORT} 2>/dev/null; do sleep 1; done
echo "[bgutil] ready on port ${BGUTIL_PORT}"

start_usque
echo "[usque] waiting for port ${USQUE_PORT}..."
until nc -z 127.0.0.1 ${USQUE_PORT} 2>/dev/null; do sleep 1; done
echo "[usque] ready on port ${USQUE_PORT}"
until nc -z 127.0.0.1 ${USQUE_HTTP_PORT} 2>/dev/null; do sleep 1; done
echo "[usque] http proxy ready on port ${USQUE_HTTP_PORT}"

if yt-dlp -v 2>&1 | grep -qi "Plugin directories"; then
  echo "[check] ✓ yt-dlp plugins loaded"
else
  echo "[check] WARNING: yt-dlp plugin directories not found"
fi

watch_bgutil &
watch_usque &
keepalive_usque &

exec node src/index.js