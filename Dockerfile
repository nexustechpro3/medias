FROM node:20-slim

RUN apt-get update && apt-get install -y \
    python3 python3-pip \
    ffmpeg \
    wget \
    netcat-openbsd \
    ca-certificates \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

RUN wget -qO /usr/local/bin/yt-dlp \
    https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp \
    && chmod +x /usr/local/bin/yt-dlp

# Rust bgutil — single binary, no memory leaks, same HTTP API
RUN wget -qO /usr/local/bin/bgutil-pot \
    https://github.com/jim60105/bgutil-ytdlp-pot-provider-rs/releases/latest/download/bgutil-pot-linux-x86_64 \
    && chmod +x /usr/local/bin/bgutil-pot

RUN pip3 install bgutil-ytdlp-pot-provider --break-system-packages
RUN pip3 install curl_cffi --break-system-packages
RUN wget -qO /tmp/deno.zip "https://github.com/denoland/deno/releases/download/v2.1.4/deno-x86_64-unknown-linux-gnu.zip" \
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