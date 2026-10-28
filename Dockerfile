FROM node:20-slim

RUN apt-get update && apt-get install -y \
    python3 python3-pip \
    ffmpeg \
    wget \
    curl \
    netcat-openbsd \
    ca-certificates \
    iproute2 \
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

# Install warp-svc (Cloudflare WARP client)
RUN curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg | gpg --dearmor -o /usr/share/keyrings/cloudflare-warp-archive-keyring.gpg \
    && echo "deb [signed-by=/usr/share/keyrings/cloudflare-warp-archive-keyring.gpg] https://pkg.cloudflareclient.com/ bookworm main" \
    | tee /etc/apt/sources.list.d/cloudflare-client.list \
    && apt-get update && apt-get install -y cloudflare-warp \
    && rm -rf /var/lib/apt/lists/*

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