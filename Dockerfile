FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    curl wget ca-certificates gnupg \
    python3 python3-pip \
    ffmpeg \
    netcat-openbsd \
    procps \
    unzip \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL https://deb.nodesource.com/setup_24.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*

RUN ARCH=$(uname -m) \
    && case "$ARCH" in \
        x86_64)  DENO_ARCH="x86_64" ;; \
        aarch64) DENO_ARCH="aarch64" ;; \
        *) echo "ERROR: Unsupported arch: $ARCH" && exit 1 ;; \
    esac \
    && wget -qO /tmp/deno.zip \
        "https://github.com/denoland/deno/releases/latest/download/deno-${DENO_ARCH}-unknown-linux-gnu.zip" \
    && unzip -q /tmp/deno.zip -d /usr/local/bin/ \
    && chmod +x /usr/local/bin/deno \
    && rm /tmp/deno.zip \
    && pip3 install --pre yt-dlp bgutil-ytdlp-pot-provider==2.0.2 curl_cffi \
    --break-system-packages --root-user-action=ignore

RUN yt-dlp -v 2>&1 | grep -qi "Plugin directories" \
    && python3 -c "from yt_dlp_plugins.extractor.getpot_bgutil_http import BgUtilHTTPPTP; print('✓ bgutil plugin imports OK')" \
    || (echo "ERROR: bgutil plugin not importable" && exit 1)

RUN wget -qO /tmp/bgutil.tar.gz \
    https://github.com/Brainicism/bgutil-ytdlp-pot-provider/archive/refs/tags/2.0.2.tar.gz \
    && mkdir -p /opt/bgutil \
    && tar -xzf /tmp/bgutil.tar.gz -C /opt/bgutil --strip-components=1 \
    && cd /opt/bgutil/server \
    && npm ci \
    && npx tsc \
    && rm /tmp/bgutil.tar.gz

WORKDIR /app

COPY package.json ./

RUN npm install --omit=dev \
    && node -e "import('lru-cache').then(() => console.log('✓ lru-cache OK')).catch(e => { console.error('✗ lru-cache MISSING:', e.message); process.exit(1) })"

COPY src/ ./src/
COPY start.sh ./
RUN chmod +x ./start.sh

RUN which nc pgrep wget ffmpeg yt-dlp node \
    && node --version \
    && yt-dlp --version \
    && echo "✓ all tools present"

ENV PORT=8080
EXPOSE 8080

CMD ["./start.sh"]