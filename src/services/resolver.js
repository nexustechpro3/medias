import { LRUCache } from 'lru-cache'
import { YTDLP_BIN, POT_ARGS, TIMEOUT_RESOLVE, CACHE_TTL_RESOLVE, CACHE_TTL_EXTRACTORS } from '../constants/index.js'
import { spawnCollect } from './process.js'
import { buildFormatSelector } from './format.js'
import { mapYtDlpError, ApiError, CODES } from '../utils/errors.js'
import { shapeInfo, isVideo, isAudioOnly, isUnknown, normalizeFormats } from '../utils/shape.js'

const BASE_ARGS = [
  '--no-warnings', '--no-playlist', '--dump-single-json',
  '--socket-timeout', '30', '--no-check-certificates',
]

const BGUTIL_BASE = 'http://127.0.0.1:4416'

let invalidating = null

async function invalidateBgutil(keyToEvict) {
  if (invalidating) return invalidating
  console.warn('[bgutil] invalidating caches...')
  invalidating = Promise.all([
    fetch(`${BGUTIL_BASE}/invalidate_caches`, { method: 'POST' }).catch(() => { }),
    fetch(`${BGUTIL_BASE}/invalidate_it`, { method: 'POST' }).catch(() => { }),
  ]).finally(() => {
    invalidating = null
    if (keyToEvict) resolveCache.delete(keyToEvict)
    console.log('[bgutil] caches invalidated')
  })
  return invalidating
}

async function runYtDlp(args, signal) {
  let raw
  try {
    raw = await spawnCollect(YTDLP_BIN, args, { timeout: TIMEOUT_RESOLVE, signal })
  } catch (err) {
    console.error('[yt-dlp] spawn error:', err.message?.slice(0, 300))
    throw err.message?.includes('timed out') ? mapYtDlpError('timed out') : mapYtDlpError(err.message)
  }
  try { return JSON.parse(raw.stdout) }
  catch {
    console.error('[yt-dlp] stderr:', raw.stderr?.slice(0, 300))
    throw mapYtDlpError(raw.stderr || 'Failed to parse yt-dlp output')
  }
}

const isAuthOrBotError = (err) =>
  err?.code === CODES.AUTH_REQUIRED || err?.code === CODES.UPSTREAM_FAILED

async function runYtDlpWithRetry(args, userSignal, lruSignal, cacheKey) {
  try {
    return await runYtDlp(args, userSignal ?? lruSignal)
  } catch (err) {
    if (!isAuthOrBotError(err)) throw err
    if (userSignal?.aborted) throw err
    console.warn('[bgutil] auth/bot error — invalidating and retrying...')
    await invalidateBgutil(cacheKey)
    try {
      return await runYtDlp(args, null)
    } catch (retryErr) {
      console.error('[bgutil] retry failed:', retryErr?.code, retryErr?.message)
      throw retryErr
    }
  }
}

const resolveCache = new LRUCache({
  max: 500,
  ttl: CACHE_TTL_RESOLVE,
  fetchMethod: async (key, _, { signal: lruSignal, context }) =>
    runYtDlpWithRetry(context.args, context.signal, lruSignal, key),
})

const fetchCached = async (key, args, signal) => {
  const result = await resolveCache.fetch(key, { signal, context: { args, signal } })
  if (result === undefined) throw new ApiError(CODES.EXTRACTION_FAILED, 'Media resolution failed', 500)
  return result
}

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
  const fmts = normalizeFormats(raw)
    .filter((f) => {
      if (!f.filesize && !f.filesize_approx && !f.tbr && !f.vbr && !f.abr && !f.url) return false
      if (f.watermarked) return false
      if (type === 'video') return isVideo(f) || isUnknown(f)
      if (type === 'audio') return isAudioOnly(f)
      return isVideo(f) || isAudioOnly(f) || isUnknown(f)
    })
    .filter((f) => {
      if (qualityFilter == null) return true
      const cap = parseInt(qualityFilter, 10)
      if (isNaN(cap)) return true
      if (isAudioOnly(f)) return (f.abr || f.tbr || 0) <= cap
      const h = parseInt((f.resolution ?? '').split('x')[1], 10)
      return isUnknown(f) || (!isNaN(h) && h <= cap)
    })

  // Deduplicate: same resolution + codecs + filesize = same format, keep first
  const seen = new Set()
  const deduped = fmts.filter((f) => {
    const key = [f.resolution ?? '', f.vcodec ?? '', f.acodec ?? '', f.filesize ?? '', f.tbr ?? ''].join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  return { success: true, ...shapeInfo(raw, { baseStreamUrl, url, fmts: deduped }) }
}

const extractorCache = new LRUCache({
  max: 1,
  ttl: CACHE_TTL_EXTRACTORS,
  fetchMethod: async () => {
    const result = await spawnCollect(YTDLP_BIN, ['--list-extractors'], { timeout: 30_000 })
    return result.stdout.split('\n').map((l) => l.trim()).filter((l) => l && !l.includes('CURRENTLY BROKEN'))
  },
})

export const listExtractors = () => extractorCache.fetch('list')