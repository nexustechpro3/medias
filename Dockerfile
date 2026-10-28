FROM node:20-slim

RUN apt-get update && apt-get install -y \
    python3 python3-pip \
    ffmpeg \
    wget \
    curl \
    netcat-openbsd \
    ca-certificates \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install yt-dlp bgutil-ytdlp-pot-provider curl_cffi --break-system-packages --root-user-action=ignore

RUN wget -qO /usr/local/bin/bgutil-pot \
    https://github.com/jim60105/bgutil-ytdlp-pot-provider-rs/releases/latest/download/bgutil-pot-linux-x86_64 \
    && chmod +x /usr/local/bin/bgutil-pot

RUN wget -qO /tmp/deno.zip "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip" \
    && python3 -c "import zipfile; zipfile.ZipFile('/tmp/deno.zip').extractall('/usr/local/bin/')" \
    && chmod +x /usr/local/bin/deno \
    && rm /tmp/deno.zip

# wgcf v2.3.1 — registers WARP account + generates WireGuard config
RUN wget -qO /usr/local/bin/wgcf \
    https://github.com/ViRb3/wgcf/releases/download/v2.3.1/wgcf_2.3.1_linux_amd64 \
    && chmod +x /usr/local/bin/wgcf

# wireproxy v1.1.3 — userspace WireGuard SOCKS5, no TUN, no NET_ADMIN
RUN wget -qO /tmp/wireproxy.tar.gz \
    https://github.com/windtf/wireproxy/releases/download/v1.1.3/wireproxy_linux_amd64.tar.gz \
    && tar -xzf /tmp/wireproxy.tar.gz -C /usr/local/bin/ wireproxy \
    && chmod +x /usr/local/bin/wireproxy \
    && rm /tmp/wireproxy.tar.gz

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src/ ./src/
COPY start.sh ./
RUN chmod +x ./start.sh

ENV PORT=8080
ENV WARP_PROXY=socks5://127.0.0.1:1080
EXPOSE 8080

CMD ["./start.sh"]