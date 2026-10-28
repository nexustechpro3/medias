import { LRUCache } from 'lru-cache';
import { exec } from 'child_process';
import { YTDLP_BIN, POT_ARGS, TIMEOUT_RESOLVE, CACHE_TTL_RESOLVE, CACHE_TTL_EXTRACTORS } from '../constants/index.js';
import { spawnCollect } from './process.js';
import { buildFormatSelector, normalizeFormat } from './format.js';
import { mapYtDlpError, CODES } from '../utils/errors.js';

const BASE_ARGS = [
  '--no-warnings', '--no-playlist', '--dump-single-json',
  '--no-check-certificates', '--socket-timeout', '30',
];

const FAILURE_THRESHOLD = 3;
const FAILURE_WINDOW_MS = 30_000;
const QUEUE_TIMEOUT_MS = 20_000;
const QUEUE_MAX_SIZE = 10;

const cb = { state: 'CLOSED', failures: [], queue: [], restartPromise: null };

const isAuthOrBotError = (err) => err?.code === CODES.AUTH_REQUIRED || err?.code === CODES.UPSTREAM_FAILED;
const purgeOldFailures = () => { cb.failures = cb.failures.filter(t => Date.now() - t < FAILURE_WINDOW_MS); };

function waitForRestart() {
  return new Promise((resolve, reject) => {
    if (cb.queue.length >= QUEUE_MAX_SIZE) return reject(Object.assign(new Error('Service busy'), { code: CODES.UPSTREAM_FAILED, status: 503 }));
    const timer = setTimeout(() => { cb.queue.splice(cb.queue.findIndex(q => q.timer === timer), 1); reject(Object.assign(new Error('Service temporarily unavailable'), { code: CODES.UPSTREAM_FAILED, status: 503 })); }, QUEUE_TIMEOUT_MS);
    cb.queue.push({ resolve, reject, timer });
  });
}

function flushQueue(err = null) {
  cb.queue.splice(0).forEach(({ resolve, reject, timer }) => { clearTimeout(timer); err ? reject(err) : resolve(); });
}

function waitForPort(mode, timeout = 10_000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const poll = setInterval(() => {
      exec('nc -z 127.0.0.1 4416', (err) => {
        const up = !err;
        if ((mode === 'free' && !up) || (mode === 'ready' && up)) { clearInterval(poll); resolve(); }
        else if (Date.now() - start > timeout) { clearInterval(poll); reject(new Error(`bgutil port never went ${mode}`)); }
      });
    }, 500);
  });
}

function restartBgutil() {
  if (cb.restartPromise) return cb.restartPromise;
  cb.state = 'OPEN';
  cb.restartPromise = new Promise((resolve) => {
    console.log('[bgutil] restarting...');
    exec(`for f in /proc/[0-9]*/cmdline; do grep -ql bgutil-pot $f 2>/dev/null && p=$(echo $f | cut -d/ -f3) && [ $p != ${process.pid} ] && kill -9 $p 2>/dev/null; done; true`, async () => {
      try {
        await waitForPort('free');
        await new Promise((r) => exec('bgutil-pot server --host 127.0.0.1 --port 4416 &', r));
        await waitForPort('ready');
        await new Promise((resolve, reject) => { exec('wget -qO- --post-data=\'{"content_binding":""}\' --header="Content-Type: application/json" http://127.0.0.1:4416/get_pot', (err, stdout) => { try { const r = JSON.parse(stdout); r.poToken ? resolve() : reject(new Error('bgutil returned invalid response')); } catch { reject(new Error('bgutil health check failed')); } }); });
        resolveCache.clear(); flushQueue(); console.log('[bgutil] restarted successfully');
      } catch (e) {
        console.error('[bgutil] restart failed, state reset to CLOSED:', e.message, '| stack:', e.stack);
        cb.state = 'CLOSED'; cb.failures = []; cb.restartPromise = null;
        flushQueue(e);
      }
      resolve();
    });
  });
  return cb.restartPromise;
}

async function runYtDlp(args, signal) {
  if (cb.state === 'OPEN') await waitForRestart();
  let result;
  try {
    result = await spawnCollect(YTDLP_BIN, args, { timeout: TIMEOUT_RESOLVE, signal });
  } catch (err) {
    console.error('[yt-dlp] error:', err.message);
    const mapped = err.message.includes('timed out') ? mapYtDlpError('timed out') : mapYtDlpError(err.message);
    if (isAuthOrBotError(mapped)) { purgeOldFailures(); cb.failures.push(Date.now()); if (cb.failures.length >= FAILURE_THRESHOLD) { restartBgutil(); await waitForRestart(); } }
    throw mapped;
  }
  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    console.error('[yt-dlp] stderr:', result.stderr); const err = mapYtDlpError(result.stderr || 'Failed to parse yt-dlp output');
    if (isAuthOrBotError(err)) { purgeOldFailures(); cb.failures.push(Date.now()); if (cb.failures.length >= FAILURE_THRESHOLD) { restartBgutil(); await waitForRestart(); } }
    throw err;
  }
  if (cb.state === 'HALF_OPEN') cb.state = 'CLOSED';
  return parsed;
}

// LRU cache — fetchMethod uses context to receive the args and signal from the caller.
const resolveCache = new LRUCache({
  max: 500,
  ttl: CACHE_TTL_RESOLVE,
  fetchMethod: async (_key, _, { signal, context }) => runYtDlp(context.args, signal),
});

function fetch(key, args, signal) {
  return resolveCache.fetch(key, { signal, context: { args } });
}

// ─── Resolvers ────────────────────────────────────────────────────────────────

export async function resolveMedia(url, { type = 'video', quality = 'best', signal } = {}) {
  const format = buildFormatSelector(type, quality);
  const key = `resolve\0${url}\0${format}`;
  return fetch(key, [...BASE_ARGS, '--format', format, ...POT_ARGS, url], signal);
}

export async function resolveInfo(url, { signal } = {}) {
  const key = `meta\0${url}`;
  return fetch(key, [...BASE_ARGS, '--skip-download', ...POT_ARGS, url], signal);
}

// resolveFormats uses the same yt-dlp invocation as resolveInfo — share the cache entry.
export const resolveFormats = resolveInfo;

export async function resolveAllFormats(url, { type = 'both', qualityFilter = null, signal, baseStreamUrl } = {}) {
  const raw = await resolveInfo(url, { signal });

  const isVideo = (f) => f.vcodec && f.vcodec !== 'none';
  const isAudioOnly = (f) => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none');
  const streamType = (f) => (isAudioOnly(f) ? 'audio' : 'video');

  let fmts = (raw.formats || []).filter((f) => {
    if (!f.filesize && !f.filesize_approx && !f.tbr && !f.vbr && !f.abr) return false;
    if (type === 'video') return isVideo(f);
    if (type === 'audio') return isAudioOnly(f);
    return isVideo(f) || isAudioOnly(f);
  });

  if (qualityFilter) {
    const n = parseInt(qualityFilter, 10);
    if (!isNaN(n)) {
      fmts = fmts.filter((f) => {
        if (isAudioOnly(f)) return (f.abr || f.tbr || 0) <= n;
        const h = parseInt((f.resolution || '').split('x')[1], 10);
        return !isNaN(h) && h <= n;
      });
    }
  }

  return {
    success: true,
    title: raw.title || null,
    thumbnail: raw.thumbnail || null,
    duration: raw.duration || null,
    duration_string: raw.duration_string || null,
    uploader: raw.uploader || null,
    platform: raw.extractor_key || raw.extractor || null,
    webpage_url: raw.webpage_url || null,
    formats: fmts.map((f) => {
      const normalized = normalizeFormat(f);
      normalized.url = `${baseStreamUrl}/stream?${new URLSearchParams({ url, type: streamType(f), quality: f.format_id })}`;
      return Object.fromEntries(Object.entries(normalized).filter(([, v]) => v !== null));
    }),
  };
}

// Extractor list — long-lived separate cache entry.
const extractorCache = new LRUCache({
  max: 1,
  ttl: CACHE_TTL_EXTRACTORS,
  fetchMethod: async () => {
    const result = await spawnCollect(YTDLP_BIN, ['--list-extractors'], { timeout: 30_000 });
    return result.stdout.split('\n').map((l) => l.trim()).filter((l) => l && !l.includes('CURRENTLY BROKEN'));
  },
});

export async function listExtractors() {
  return extractorCache.fetch('list');
}

// ─── Response shapers ─────────────────────────────────────────────────────────

export function extractMediaResponse(raw, type = 'video') {
  const directUrl = raw.url || null;
  const splitUrls = !directUrl && raw.requested_formats?.length
    ? raw.requested_formats.map((f) => ({
      url: f.url,
      ext: f.ext,
      resolution: f.resolution || null,
      vcodec: f.vcodec && f.vcodec !== 'none' ? f.vcodec : null,
      acodec: f.acodec && f.acodec !== 'none' ? f.acodec : null,
      filesize: f.filesize || f.filesize_approx || null,
    }))
    : null;

  return {
    success: true,
    url: directUrl,
    urls: splitUrls,
    is_split: !!splitUrls,
    title: raw.title || null,
    thumbnail: raw.thumbnail || null,
    duration: raw.duration || null,
    duration_string: raw.duration_string || null,
    ext: raw.ext || null,
    resolution: raw.resolution || null,
    filesize: raw.filesize || raw.filesize_approx || null,
    uploader: raw.uploader || null,
    platform: raw.extractor_key || raw.extractor || null,
    webpage_url: raw.webpage_url || null,
  };
}

export function extractInfoResponse(raw) {
  return {
    success: true,
    id: raw.id || null,
    title: raw.title || null,
    description: raw.description || null,
    thumbnail: raw.thumbnail || null,
    thumbnails: (raw.thumbnails || []).map((t) => ({ url: t.url, width: t.width || null, height: t.height || null })),
    duration: raw.duration || null,
    duration_string: raw.duration_string || null,
    upload_date: raw.upload_date || null,
    timestamp: raw.timestamp || null,
    uploader: raw.uploader || null,
    uploader_url: raw.uploader_url || null,
    channel: raw.channel || null,
    channel_id: raw.channel_id || null,
    channel_url: raw.channel_url || null,
    platform: raw.extractor_key || raw.extractor || null,
    webpage_url: raw.webpage_url || null,
    view_count: raw.view_count ?? null,
    like_count: raw.like_count ?? null,
    comment_count: raw.comment_count ?? null,
    repost_count: raw.repost_count ?? null,
    tags: raw.tags || null,
    categories: raw.categories || null,
    age_limit: raw.age_limit ?? null,
    is_live: raw.is_live ?? null,
    was_live: raw.was_live ?? null,
    availability: raw.availability || null,
    chapters: raw.chapters || null,
    subtitles: raw.subtitles ? Object.keys(raw.subtitles) : null,
    automatic_captions: raw.automatic_captions ? Object.keys(raw.automatic_captions) : null,
  };
}
