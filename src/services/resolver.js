import CircuitBreaker from 'opossum'
import { exec, execFile } from 'child_process'
import { LRUCache } from 'lru-cache'
import { YTDLP_BIN, POT_ARGS, TIMEOUT_RESOLVE, CACHE_TTL_RESOLVE, CACHE_TTL_EXTRACTORS } from '../constants/index.js'
import { spawnCollect } from './process.js'
import { buildFormatSelector, normalizeFormat } from './format.js'
import { mapYtDlpError, CODES } from '../utils/errors.js'

// ─── Constants ────────────────────────────────────────────────────────────────

const BASE_ARGS = [
  '--no-warnings', '--no-playlist', '--dump-single-json',
  '--no-check-certificates', '--socket-timeout', '30',
]

const BGUTIL_SERVER = '/opt/bgutil/server/build/main.js'
const BGUTIL_PORT = 4416
const PID_POLL_MS = 200
const PID_TIMEOUT_MS = 12_000
const HEALTH_TIMEOUT = 8_000

// ─── bgutil process handle ────────────────────────────────────────────────────
// Stored when we start bgutil ourselves so we can kill by PID instead of
// grepping /proc. An external start (container init) leaves this null and
// we fall back to a pgrep sweep only for the first restart.

let bgutilPid = null

// ─── PID-based helpers ────────────────────────────────────────────────────────

/**
 * Returns true if the process is still alive, false if ESRCH (gone).
 * Throws for any other errno (e.g. EPERM).
 */
function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    if (e.code === 'ESRCH') return false
    throw e
  }
}

/**
 * Poll until `pid` is gone or the deadline passes.
 * Resolves true when the process has exited, false on timeout.
 */
function waitForPidGone(pid, timeoutMs = PID_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs
    const poll = setInterval(() => {
      try {
        if (!isAlive(pid)) { clearInterval(poll); return resolve(true) }
      } catch { clearInterval(poll); return resolve(true) } // EPERM etc. → assume gone
      if (Date.now() >= deadline) { clearInterval(poll); resolve(false) }
    }, PID_POLL_MS)
  })
}

/**
 * Kill bgutil by stored PID (SIGKILL) and wait for the process to fully exit.
 * Falls back to pgrep when no PID is stored (externally started container).
 */
async function killBgutil() {
  if (bgutilPid != null) {
    try { process.kill(bgutilPid, 'SIGKILL') } catch { /* already gone */ }
    await waitForPidGone(bgutilPid)
    bgutilPid = null
    return
  }

  // Fallback: bgutil was started externally (e.g. container entrypoint)
  await new Promise((resolve) => {
    exec(
      `pgrep -f "node.*main\\.js" | grep -v ${process.pid} | while read p; do kill -9 "$p" 2>/dev/null; done`,
      () => resolve(),
    )
  })
  // Fixed delay instead of port-polling — eliminates the race where the port
  // briefly appears free before the stale process fully releases it.
  await new Promise((r) => setTimeout(r, 600))
}

/**
 * Spawn bgutil and record its PID so future restarts kill by PID directly.
 */
function startBgutil() {
  return new Promise((resolve, reject) => {
    const child = execFile('node', [BGUTIL_SERVER], { detached: true, stdio: 'ignore' })
    child.unref()
    child.on('error', reject)
    // setImmediate gives the process one tick to fail on a bad exec before
    // we resolve — real readiness is confirmed by healthCheck() after this.
    setImmediate(() => { bgutilPid = child.pid; resolve() })
  })
}

/**
 * Poll bgutil's /ping endpoint until it responds with a valid version field.
 */
function healthCheck(timeoutMs = HEALTH_TIMEOUT) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('bgutil health check timed out')),
      timeoutMs,
    )
    exec(`wget -qO- http://127.0.0.1:${BGUTIL_PORT}/ping`, (err, stdout) => {
      clearTimeout(timer)
      try {
        const body = JSON.parse(stdout)
        body.version ? resolve() : reject(new Error('bgutil ping: missing version'))
      } catch {
        reject(new Error('bgutil ping: invalid JSON'))
      }
    })
  })
}

/**
 * Full restart sequence: kill → wait for PID gone → start → health-check.
 * Triggered by the circuit breaker's `open` event.
 * Never throws — opossum's resetTimeout will probe via halfOpen automatically.
 */
async function restartBgutil() {
  console.log('[bgutil] restarting...')
  try {
    await killBgutil()
    await startBgutil()
    await healthCheck()
    resolveCache.clear()
    console.log('[bgutil] restarted — cache cleared')
  } catch (err) {
    console.error('[bgutil] restart failed:', err.message)
  }
}

// ─── yt-dlp runner ───────────────────────────────────────────────────────────

async function runYtDlp(args, signal) {
  let raw
  try {
    raw = await spawnCollect(YTDLP_BIN, args, { timeout: TIMEOUT_RESOLVE, signal })
  } catch (err) {
    throw err.message?.includes('timed out')
      ? mapYtDlpError('timed out')
      : mapYtDlpError(err.message)
  }

  try {
    return JSON.parse(raw.stdout)
  } catch {
    throw mapYtDlpError(raw.stderr || 'Failed to parse yt-dlp output')
  }
}

// ─── Circuit breaker (opossum v10) ───────────────────────────────────────────
//
// Only AUTH_REQUIRED and UPSTREAM_FAILED count toward the failure threshold.
// Every other yt-dlp error (bad URL, geo-block, parse failure, rate limit) is
// transparent to the CB via errorFilter so routine errors never trip it.
//
// Flow:
//   CLOSED  → 3+ fires with ≥60% auth/bot failures → OPEN
//   OPEN    → restartBgutil() fires; after resetTimeout (35s) → HALF_OPEN
//   HALF_OPEN → next fire is a live probe; success → CLOSED, failure → OPEN

const isAuthOrBotError = (err) =>
  err?.code === CODES.AUTH_REQUIRED || err?.code === CODES.UPSTREAM_FAILED

const ytDlpBreaker = new CircuitBreaker(runYtDlp, {
  // opossum v10 requires Node >= 22 — confirmed on this stack.

  // Disable CB-level timeout: spawnCollect enforces its own via TIMEOUT_RESOLVE.
  timeout: false,

  // Need at least 3 fires in the rolling window before the CB can trip.
  // Prevents a single cold-start failure from opening the circuit.
  volumeThreshold: 3,

  // Trip when ≥ 60% of fires are auth/bot errors.
  errorThresholdPercentage: 60,

  // Rolling stats window — must accumulate volumeThreshold within this period.
  rollingCountTimeout: 30_000,

  // Stay OPEN for 35s before probing with a halfOpen request.
  // bgutil typically restarts in ~10s; 35s gives comfortable headroom.
  resetTimeout: 35_000,

  // Only auth/bot errors count as CB failures — everything else passes through.
  errorFilter: (err) => !isAuthOrBotError(err),

  // Human-readable name for logs and metrics.
  name: 'yt-dlp',
})

ytDlpBreaker.on('open', () => {
  console.warn('[circuit:yt-dlp] OPEN — triggering bgutil restart')
  restartBgutil()
})

ytDlpBreaker.on('halfOpen', () => {
  console.log('[circuit:yt-dlp] HALF-OPEN — sending probe request')
})

ytDlpBreaker.on('close', () => {
  console.log('[circuit:yt-dlp] CLOSED — service recovered, cache cleared')
  resolveCache.clear()
})

ytDlpBreaker.on('failure', (err) => {
  if (isAuthOrBotError(err)) {
    console.warn('[circuit:yt-dlp] auth/bot failure counted:', err.message)
  }
})

// Fallback throws a structured 503 — callers get a clean error, not a hang.
// Per v10 docs: fallback is triggered when the breaker is OPEN or HALF-OPEN
// and the probe fails. It is counted as a failure internally by opossum.
ytDlpBreaker.fallback(() => {
  throw Object.assign(
    new Error('Service temporarily unavailable'),
    { code: CODES.UPSTREAM_FAILED, status: 503 },
  )
})

// ─── LRU cache ───────────────────────────────────────────────────────────────
//
// The LRU fetchMethod passes its own AbortSignal to opossum. The user-facing
// signal (from the HTTP request) is stored in context and forwarded to
// spawnCollect so yt-dlp itself is killed when the client disconnects.

const resolveCache = new LRUCache({
  max: 500,
  ttl: CACHE_TTL_RESOLVE,
  fetchMethod: async (_key, _, { signal: lruSignal, context }) =>
    ytDlpBreaker.fire(context.args, context.signal ?? lruSignal),
})

const fetchCached = (key, args, signal) =>
  resolveCache.fetch(key, { signal, context: { args, signal } })

// ─── Public resolvers ─────────────────────────────────────────────────────────

export async function resolveMedia(url, { type = 'video', quality = 'best', signal } = {}) {
  const format = buildFormatSelector(type, quality)
  return fetchCached(
    `resolve\0${url}\0${format}`,
    [...BASE_ARGS, '--format', format, ...POT_ARGS, url],
    signal,
  )
}

export async function resolveInfo(url, { signal } = {}) {
  return fetchCached(
    `meta\0${url}`,
    [...BASE_ARGS, '--skip-download', ...POT_ARGS, url],
    signal,
  )
}

export const resolveFormats = resolveInfo

export async function resolveAllFormats(url, { type = 'both', qualityFilter = null, signal, baseStreamUrl } = {}) {
  const raw = await resolveInfo(url, { signal })

  const isVideo = (f) =>
    (f.vcodec && f.vcodec !== 'none') ||
    (f.video_ext && f.video_ext !== 'none')

  const isAudioOnly = (f) =>
    !isVideo(f) &&
    ((f.acodec && f.acodec !== 'none') ||
      (f.audio_ext && f.audio_ext !== 'none'))

  const isUnknown = (f) =>
    !isVideo(f) && !isAudioOnly(f) && !!f.url

  const streamType = (f) => (isAudioOnly(f) ? 'audio' : 'video')

  const formats = raw.formats?.length
    ? raw.formats
    : raw.url ? [{ ...raw, format_id: raw.format_id ?? '0' }] : []

  let fmts = formats.filter((f) => {
    if (!f.filesize && !f.filesize_approx && !f.tbr && !f.vbr && !f.abr && !f.url) return false
    if (type === 'video') return isVideo(f) || isUnknown(f)
    if (type === 'audio') return isAudioOnly(f)
    return isVideo(f) || isAudioOnly(f) || isUnknown(f)
  })

  if (qualityFilter != null) {
    const cap = parseInt(qualityFilter, 10)
    if (!isNaN(cap)) {
      fmts = fmts.filter((f) => {
        if (isAudioOnly(f)) return (f.abr || f.tbr || 0) <= cap
        const h = parseInt((f.resolution ?? '').split('x')[1], 10)
        return isUnknown(f) || (!isNaN(h) && h <= cap)
      })
    }
  }

  return {
    success: true,
    title: raw.title ?? null,
    thumbnail: raw.thumbnail ?? null,
    duration: raw.duration ?? null,
    duration_string: raw.duration_string ?? null,
    uploader: raw.uploader ?? null,
    platform: raw.extractor_key ?? raw.extractor ?? null,
    webpage_url: raw.webpage_url ?? null,
    formats: fmts.map((f) => {
      const normalized = normalizeFormat(f)
      normalized.url = `${baseStreamUrl}/stream?${new URLSearchParams({
        url,
        type: streamType(f),
        quality: f.format_id,
      })}`
      return Object.fromEntries(Object.entries(normalized).filter(([, v]) => v !== null))
    }),
  }
}

// ─── Extractor list ───────────────────────────────────────────────────────────

const extractorCache = new LRUCache({
  max: 1,
  ttl: CACHE_TTL_EXTRACTORS,
  fetchMethod: async () => {
    const result = await spawnCollect(YTDLP_BIN, ['--list-extractors'], { timeout: 30_000 })
    return result.stdout
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.includes('CURRENTLY BROKEN'))
  },
})

export const listExtractors = () => extractorCache.fetch('list')

// ─── Response shapers ─────────────────────────────────────────────────────────

export function extractMediaResponse(raw) {
  const directUrl = raw.url ?? null

  const splitUrls = !directUrl && raw.requested_formats?.length
    ? raw.requested_formats.map((f) => ({
      url: f.url,
      ext: f.ext,
      resolution: f.resolution ?? null,
      vcodec: f.vcodec && f.vcodec !== 'none' ? f.vcodec : null,
      acodec: f.acodec && f.acodec !== 'none' ? f.acodec : null,
      filesize: f.filesize || f.filesize_approx || null,
    }))
    : null

  return {
    success: true,
    url: directUrl,
    urls: splitUrls,
    is_split: !!splitUrls,
    title: raw.title ?? null,
    thumbnail: raw.thumbnail ?? null,
    duration: raw.duration ?? null,
    duration_string: raw.duration_string ?? null,
    ext: raw.ext ?? null,
    resolution: raw.resolution ?? null,
    filesize: raw.filesize || raw.filesize_approx || null,
    uploader: raw.uploader ?? null,
    platform: raw.extractor_key ?? raw.extractor ?? null,
    webpage_url: raw.webpage_url ?? null,
  }
}

export function extractInfoResponse(raw) {
  return {
    success: true,
    id: raw.id ?? null,
    title: raw.title ?? null,
    description: raw.description ?? null,
    thumbnail: raw.thumbnail ?? null,
    thumbnails: (raw.thumbnails ?? []).map((t) => ({
      url: t.url,
      width: t.width ?? null,
      height: t.height ?? null,
    })),
    duration: raw.duration ?? null,
    duration_string: raw.duration_string ?? null,
    upload_date: raw.upload_date ?? null,
    timestamp: raw.timestamp ?? null,
    uploader: raw.uploader ?? null,
    uploader_url: raw.uploader_url ?? null,
    channel: raw.channel ?? null,
    channel_id: raw.channel_id ?? null,
    channel_url: raw.channel_url ?? null,
    platform: raw.extractor_key ?? raw.extractor ?? null,
    webpage_url: raw.webpage_url ?? null,
    view_count: raw.view_count ?? null,
    like_count: raw.like_count ?? null,
    comment_count: raw.comment_count ?? null,
    repost_count: raw.repost_count ?? null,
    tags: raw.tags ?? null,
    categories: raw.categories ?? null,
    age_limit: raw.age_limit ?? null,
    is_live: raw.is_live ?? null,
    was_live: raw.was_live ?? null,
    availability: raw.availability ?? null,
    chapters: raw.chapters ?? null,
    subtitles: raw.subtitles ? Object.keys(raw.subtitles) : null,
    automatic_captions: raw.automatic_captions ? Object.keys(raw.automatic_captions) : null,
  }
}