#!/bin/sh
set -e

BGUTIL_PORT=4416
WARP_DIR=/app/.warp

mkdir -p $WARP_DIR

if [ ! -f "$WARP_DIR/wireproxy.conf" ]; then
    echo "[warp] registering WARP account..."
    cd $WARP_DIR
    wgcf register --accept-tos
    wgcf generate

    PRIVATE_KEY=$(grep "PrivateKey" wgcf-profile.conf | awk '{print $3}')
    PEER_KEY=$(grep "PublicKey" wgcf-profile.conf | awk '{print $3}')
    ENDPOINT=$(grep "Endpoint" wgcf-profile.conf | awk '{print $3}')
    ADDRESS=$(grep "Address" wgcf-profile.conf | head -1 | awk '{print $3}')

    cat > wireproxy.conf << EOF
[Interface]
PrivateKey = ${PRIVATE_KEY}
Address = ${ADDRESS}
DNS = 1.1.1.1
MTU = 1280

[Peer]
PublicKey = ${PEER_KEY}
Endpoint = ${ENDPOINT}
AllowedIPs = 0.0.0.0/0, ::/0

[Socks5]
BindAddress = 127.0.0.1:1080
EOF
    cd /app
    echo "[warp] config generated"
fi

echo "[warp] starting wireproxy..."
wireproxy -c $WARP_DIR/wireproxy.conf -s &

echo "[warp] waiting for SOCKS5 on port 1080..."
until nc -z 127.0.0.1 1080 2>/dev/null; do sleep 1; done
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