FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive

# ─── System deps ─────────────────────────────────────────────────────────────
RUN apt-get update && apt-get install -y \
    curl wget ca-certificates gnupg \
    python3 python3-pip \
    ffmpeg \
    netcat-openbsd \
    procps \
    unzip \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# ─── Node.js 24 LTS ──────────────────────────────────────────────────────────
RUN curl -fsSL https://deb.nodesource.com/setup_24.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*

# ─── Deno >= 2.0.0 (JS runtime for yt-dlp challenges) ───────────────────────
RUN wget -qO /tmp/deno.zip "https://github.com/denoland/deno/releases/latest/download/deno-x86_64-unknown-linux-gnu.zip" \
    && unzip -q /tmp/deno.zip -d /usr/local/bin/ \
    && chmod +x /usr/local/bin/deno \
    && rm /tmp/deno.zip

# ─── yt-dlp nightly + bgutil pip plugin + curl_cffi ─────────────────────────
RUN pip3 install --pre yt-dlp bgutil-ytdlp-pot-provider==2.0.2 curl_cffi \
    --break-system-packages --root-user-action=ignore

# ─── bgutil Node.js HTTP server v2.0.2 ───────────────────────────────────────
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

# ─── Install app deps + verify critical packages are present ─────────────────
RUN npm install --omit=dev \
    && node -e "import('opossum').then(() => console.log('✓ opossum OK')).catch(e => { console.error('✗ opossum MISSING:', e.message); process.exit(1) })" \
    && node -e "import('lru-cache').then(() => console.log('✓ lru-cache OK')).catch(e => { console.error('✗ lru-cache MISSING:', e.message); process.exit(1) })"

COPY src/ ./src/
COPY start.sh ./
RUN chmod +x ./start.sh

# ─── Sanity-check all runtime tools are reachable ────────────────────────────
RUN which nc pgrep wget ffmpeg yt-dlp node \
    && node --version \
    && yt-dlp --version \
    && echo "✓ all tools present"

ENV PORT=8080
EXPOSE 8080

CMD ["./start.sh"]