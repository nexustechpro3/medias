import { execSync } from 'child_process';
export const PORT = parseInt(process.env.PORT) || 8080;
export const YTDLP_BIN = process.env.YTDLP_BIN || 'yt-dlp';
export const FFMPEG_BIN = process.env.FFMPEG_BIN || 'ffmpeg';

// POT token server for YouTube (bgutil-ytdlp-pot-provider)
export const POT_BASE_URL = process.env.POT_BASE_URL || 'http://127.0.0.1:4416';
const DENO_PATH = (() => { try { return execSync('which deno').toString().trim(); } catch { return null; } })();
const WARP_PROXY = process.env.WARP_PROXY || null
export const POT_ARGS = [
    '--extractor-args', `youtubepot-bgutilhttp:base_url=${POT_BASE_URL}`,
    '--extractor-args', `youtube:player_client=web,tv,default`,
    '--remote-components', 'ejs:github',
    ...(DENO_PATH ? ['--js-runtimes', `deno:${DENO_PATH}`] : []),
    ...(WARP_PROXY ? ['--proxy', WARP_PROXY] : []),
]
// Timeouts (ms)
export const TIMEOUT_RESOLVE = parseInt(process.env.TIMEOUT_RESOLVE) || 45_000;
export const TIMEOUT_FFMPEG = parseInt(process.env.TIMEOUT_FFMPEG) || 300_000;
export const TIMEOUT_HTTP = parseInt(process.env.TIMEOUT_HTTP) || 20_000;
export const TIMEOUT_PROCESS_KILL = 5_000;

// Concurrency
export const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT) || 8;
export const MAX_BATCH = parseInt(process.env.MAX_BATCH) || 10;
export const BATCH_CONCURRENCY = parseInt(process.env.BATCH_CONCURRENCY) || 3;

// Rate limiting (requests per window)
export const RATE_WINDOW_MS = 60_000;
export const RATE_LIMIT_RESOLVE = parseInt(process.env.RATE_LIMIT_RESOLVE) || 30;
export const RATE_LIMIT_STREAM = parseInt(process.env.RATE_LIMIT_STREAM) || 20;
export const RATE_LIMIT_BATCH = parseInt(process.env.RATE_LIMIT_BATCH) || 5;
export const RATE_LIMIT_INFO = parseInt(process.env.RATE_LIMIT_INFO) || 30;

// Cache TTL (ms)
export const CACHE_TTL_RESOLVE = parseInt(process.env.CACHE_TTL_RESOLVE) || 120_000;
export const CACHE_TTL_EXTRACTORS = 3_600_000;

// Trusted URL schemes (SSRF protection)
export const ALLOWED_SCHEMES = new Set(['http:', 'https:']);

// Private IP ranges for SSRF protection
export const PRIVATE_IP_RE = /^(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1$|fc|fd|localhost)/i;

// Max download size hint (bytes) — not enforced as hard limit, used for warnings
export const MAX_DOWNLOAD_BYTES = parseInt(process.env.MAX_DOWNLOAD_BYTES) || 2_147_483_648; // 2 GB
