FROM node:20-slim

RUN apt-get update && apt-get install -y \
    python3 python3-pip \
    ffmpeg \
    wget \
    netcat-openbsd \
    ca-certificates \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Install yt-dlp via pip so plugins work
RUN pip3 install yt-dlp bgutil-ytdlp-pot-provider curl_cffi --break-system-packages --root-user-action=ignore

# Symlink so `yt-dlp` is on PATH
RUN ln -sf $(python3 -m site --user-site 2>/dev/null || echo /usr/local/lib/python3*/dist-packages)/../../bin/yt-dlp /usr/local/bin/yt-dlp || true

RUN wget -qO /tmp/deno.zip "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip" \
    && python3 -c "import zipfile; zipfile.ZipFile('/tmp/deno.zip').extractall('/usr/local/bin/')" \
    && chmod +x /usr/local/bin/deno \
    && rm /tmp/deno.zip

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src/ ./src/
COPY start.sh ./
RUN chmod +x ./start.sh

ENV PORT=8080
EXPOSE 8080

CMD ["./start.sh"]