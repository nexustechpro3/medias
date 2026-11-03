import CircuitBreaker from 'opossum'
import { exec, execFile } from 'child_process'
import { LRUCache } from 'lru-cache'
import { YTDLP_BIN, POT_ARGS, TIMEOUT_RESOLVE, CACHE_TTL_RESOLVE, CACHE_TTL_EXTRACTORS } from '../constants/index.js'
import { spawnCollect } from './process.js'
import { buildFormatSelector } from './format.js'
import { mapYtDlpError, CODES } from '../utils/errors.js'
import { shapeInfo, isVideo, isAudioOnly, isUnknown, normalizeFormats } from '../utils/shape.js'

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

// ─── bgutil state ─────────────────────────────────────────────────────────────

let bgutilPid = null  // set when WE start bgutil; null if started externally
let restartPromise = null  // in-flight restart — requests wait on this

// ─── Process / port helpers ───────────────────────────────────────────────────

function isAlive(pid) {
  try { process.kill(pid, 0); return true }
  catch (e) { if (e.code === 'ESRCH') return false; throw e }
}

function waitForPidGone(pid, timeoutMs = PID_TIMEOUT_MS) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs
    const poll = setInterval(() => {
      try { if (!isAlive(pid)) { clearInterval(poll); resolve(true) } }
      catch { clearInterval(poll); resolve(true) }
      if (Date.now() >= deadline) { clearInterval(poll); resolve(false) }
    }, PID_POLL_MS)
  })
}

function waitForPortFree(timeoutMs = 5_000) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs
    const poll = setInterval(() => {
      exec(`nc -z 127.0.0.1 ${BGUTIL_PORT}`, (err) => {
        if (err) { clearInterval(poll); resolve() } // free
        else if (Date.now() >= deadline) { clearInterval(poll); resolve() } // give up, proceed
      })
    }, 300)
  })
}

// ─── bgutil lifecycle ─────────────────────────────────────────────────────────

async function killBgutil() {
  if (bgutilPid != null) {
    try { process.kill(bgutilPid, 'SIGKILL') } catch { /* already gone */ }
    await waitForPidGone(bgutilPid)
    bgutilPid = null
    return
  }
  // Fallback: started externally — kill by cmdline, then wait for port to free
  await new Promise((resolve) => {
    exec(
      `pgrep -f "node.*main\\.js" | grep -v ${process.pid} | while read p; do kill -9 "$p" 2>/dev/null; done`,
      () => resolve(),
    )
  })
  await waitForPortFree(5_000)
}

function startBgutil() {
  return new Promise((resolve, reject) => {
    const child = execFile('node', [BGUTIL_SERVER], { detached: true, stdio: 'ignore' })
    child.unref()
    child.on('error', reject)
    setImmediate(() => { bgutilPid = child.pid; resolve() })
  })
}

function healthCheck(timeoutMs = HEALTH_TIMEOUT) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs
    const attempt = () => {
      exec(`wget -qO- http://127.0.0.1:${BGUTIL_PORT}/ping`, (_err, stdout) => {
        try { const b = JSON.parse(stdout); if (b.version) return resolve() } catch { /* not ready */ }
        if (Date.now() >= deadline) return reject(new Error('bgutil health check timed out'))
        setTimeout(attempt, 500)
      })
    }
    attempt()
  })
}

async function restartBgutil() {
  console.log('[bgutil] restarting...')
  try {
    await killBgutil()
    await startBgutil()
    await healthCheck()
    await new Promise((r) => setTimeout(r, 1_500)) // warm-up: let bgutil generate first POT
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
    throw err.message?.includes('timed out') ? mapYtDlpError('timed out') : mapYtDlpError(err.message)
  }
  try { return JSON.parse(raw.stdout) }
  catch { throw mapYtDlpError(raw.stderr || 'Failed to parse yt-dlp output') }
}

// ─── Circuit breaker ──────────────────────────────────────────────────────────

const isAuthOrBotError = (err) =>
  err?.code === CODES.AUTH_REQUIRED || err?.code === CODES.UPSTREAM_FAILED

const ytDlpBreaker = new CircuitBreaker(runYtDlp, {
  timeout: false,   // spawnCollect owns the timeout
  volumeThreshold: 3,       // min fires before CB can trip
  errorThresholdPercentage: 60,      // trip at ≥ 60% auth/bot failures
  rollingCountTimeout: 30_000,  // rolling window
  resetTimeout: 35_000,  // OPEN → HALF-OPEN after 35s
  errorFilter: (err) => !isAuthOrBotError(err), // only auth/bot errors count
  name: 'yt-dlp',
})

ytDlpBreaker.on('open', () => {
  console.warn('[circuit:yt-dlp] OPEN — triggering bgutil restart')
  restartPromise = restartBgutil().finally(() => { restartPromise = null })
})

ytDlpBreaker.on('halfOpen', () => console.log('[circuit:yt-dlp] HALF-OPEN — sending probe request'))
ytDlpBreaker.on('close', () => { console.log('[circuit:yt-dlp] CLOSED — service recovered'); resolveCache.clear() })
ytDlpBreaker.on('failure', (err) => { if (isAuthOrBotError(err)) console.warn('[circuit:yt-dlp] auth/bot failure counted:', err.message) })

ytDlpBreaker.fallback(() => {
  throw Object.assign(new Error('Service temporarily unavailable'), { code: CODES.UPSTREAM_FAILED, status: 503 })
})

// ─── LRU cache ───────────────────────────────────────────────────────────────

const resolveCache = new LRUCache({
  max: 500,
  ttl: CACHE_TTL_RESOLVE,
  fetchMethod: async (_key, _, { signal: lruSignal, context }) =>
    ytDlpBreaker.fire(context.args, context.signal ?? lruSignal),
})

// If a restart is in flight, wait for it to finish before querying the cache.
// This prevents requests from hitting opossum while OPEN and getting a 503.
const fetchCached = async (key, args, signal) => {
  if (restartPromise) {
    console.log('[circuit:yt-dlp] waiting for bgutil restart...')
    await restartPromise
  }
  return resolveCache.fetch(key, { signal, context: { args, signal } })
}

// ─── Public resolvers ─────────────────────────────────────────────────────────

export async function resolveMedia(url, { type = 'video', quality = 'best', signal } = {}) {
  const format = buildFormatSelector(type, quality)
  return fetchCached(`resolve\0${url}\0${format}`, [...BASE_ARGS, '--format', format, ...POT_ARGS, url], signal)
}

export async function resolveInfo(url, { signal } = {}) {
  return fetchCached(`meta\0${url}`, [...BASE_ARGS, '--skip-download', ...POT_ARGS, url], signal)
}

export const resolveFormats = resolveInfo

export async function resolveAllFormats(url, { type = 'both', qualityFilter = null, signal, baseStreamUrl } = {}) {
  const raw = await resolveInfo(url, { signal })
  const fmts = normalizeFormats(raw).filter((f) => {
    if (!f.filesize && !f.filesize_approx && !f.tbr && !f.vbr && !f.abr && !f.url) return false
    if (type === 'video') return isVideo(f) || isUnknown(f)
    if (type === 'audio') return isAudioOnly(f)
    return isVideo(f) || isAudioOnly(f) || isUnknown(f)
  }).filter((f) => {
    if (qualityFilter == null) return true
    const cap = parseInt(qualityFilter, 10)
    if (isNaN(cap)) return true
    if (isAudioOnly(f)) return (f.abr || f.tbr || 0) <= cap
    const h = parseInt((f.resolution ?? '').split('x')[1], 10)
    return isUnknown(f) || (!isNaN(h) && h <= cap)
  })

  return { success: true, ...shapeInfo(raw, { baseStreamUrl, url, fmts }) }
}

// ─── Extractor list ───────────────────────────────────────────────────────────

const extractorCache = new LRUCache({
  max: 1,
  ttl: CACHE_TTL_EXTRACTORS,
  fetchMethod: async () => {
    const result = await spawnCollect(YTDLP_BIN, ['--list-extractors'], { timeout: 30_000 })
    return result.stdout.split('\n').map((l) => l.trim()).filter((l) => l && !l.includes('CURRENTLY BROKEN'))
  },
})

export const listExtractors = () => extractorCache.fetch('list')