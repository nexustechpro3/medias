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

# Auto-detect arch and download the right yt-dlp + deno binaries
RUN ARCH=$(uname -m) \
    && echo "Detected architecture: $ARCH" \
    && case "$ARCH" in \
        x86_64)  YTDLP_ARCH="linux"         ; DENO_ARCH="x86_64" ;; \
        aarch64) YTDLP_ARCH="linux_aarch64" ; DENO_ARCH="aarch64" ;; \
        armv7l)  YTDLP_ARCH="linux_armv7l"  ; DENO_ARCH="" ;; \
        *) echo "Unsupported arch: $ARCH" && exit 1 ;; \
    esac \
    && wget -qO /usr/local/bin/yt-dlp \
        "https://github.com/yt-dlp/yt-dlp-nightly-builds/releases/latest/download/yt-dlp_${YTDLP_ARCH}" \
    && chmod +x /usr/local/bin/yt-dlp \
    && if [ -n "$DENO_ARCH" ]; then \
        wget -qO /tmp/deno.zip \
            "https://github.com/denoland/deno/releases/latest/download/deno-${DENO_ARCH}-unknown-linux-gnu.zip" \
        && unzip -q /tmp/deno.zip -d /usr/local/bin/ \
        && chmod +x /usr/local/bin/deno \
        && rm /tmp/deno.zip; \
    else \
        echo "WARNING: No deno binary for $ARCH, skipping"; \
    fi

# use __path__ instead of __file__ — yt_dlp_plugins is a namespace package
RUN pip3 install bgutil-ytdlp-pot-provider==2.0.2 curl_cffi \
    --break-system-packages --root-user-action=ignore \
    && PLUGIN_SRC=$(python3 -c "import yt_dlp_plugins; print(list(yt_dlp_plugins.__path__)[0])") \
    && mkdir -p /etc/yt-dlp/plugins/bgutil \
    && cp -r "$PLUGIN_SRC" /etc/yt-dlp/plugins/bgutil/yt_dlp_plugins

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
    && head -1 $(which yt-dlp) | grep -v python || (echo "ERROR: yt-dlp is pip version not standalone" && exit 1) \
    && yt-dlp -v 2>&1 | grep -i "Plugin directories" || (echo "ERROR: yt-dlp plugin dirs not found" && exit 1)

ENV PORT=8080
EXPOSE 8080

CMD ["./start.sh"]