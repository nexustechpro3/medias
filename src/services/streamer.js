import { YTDLP_BIN, POT_ARGS, TIMEOUT_FFMPEG } from '../constants/index.js';
import { spawnStream, killProcess } from './process.js';
import { resolveMedia } from './resolver.js'
import { buildFormatSelector } from './format.js';
import { ApiError, CODES } from '../utils/errors.js';
import { fetch } from 'undici';

async function proxyDirectUrl(directUrl, res, req, signal, headers = {}) {
  const ac = new AbortController()
  if (signal) signal.addEventListener('abort', () => ac.abort(), { once: true })
  req.once('close', () => ac.abort())
  const upstream = await fetch(directUrl, {
    signal: ac.signal,
    headers,
  })
  if (!upstream.ok) throw new ApiError(CODES.UPSTREAM_FAILED, `Upstream returned ${upstream.status}`, 502)
  const ct = upstream.headers.get('content-type')
  if (ct && !res.headersSent) res.setHeader('Content-Type', ct)
  for await (const chunk of upstream.body) {
    if (!res.writable) break
    res.write(chunk)
  }
  res.end()
}

export async function streamMedia(url, type, quality, req, res, signal, directUrl = null) {
  if (directUrl) return proxyDirectUrl(directUrl, res, req, signal)

  const resolved = await resolveMedia(url, { type, quality, signal: null })
  const fmt = resolved?.requested_formats?.[0] ??
    (resolved?.url ? resolved : null) ??
    resolved?.formats?.find(f => f.format_id === quality)

  if (fmt?.url) {
    return proxyDirectUrl(fmt.url, res, req, signal, fmt.http_headers ?? {})
  }

  // fallback to yt-dlp pipe if no direct URL
  const format = buildFormatSelector(type, quality) || 'bestvideo+bestaudio/best'
  const args = [
    '--no-warnings', '--no-playlist',
    '--format', format,
    '--no-check-certificates',
    '--socket-timeout', '30',
    ...POT_ARGS,
    '--output', '-',
    url,
  ]
  const proc = spawnStream(YTDLP_BIN, args, { signal })
  const timer = setTimeout(() => killProcess(proc), TIMEOUT_FFMPEG)

  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); req.off('close', onClose) }
    const onClose = () => killProcess(proc)
    req.once('close', onClose)

    let ytStderr = ''
    proc.stderr.on('data', (d) => { ytStderr += d.toString() })
    proc.stdout.on('error', () => { })
    res.on('error', () => killProcess(proc))
    proc.stdout.pipe(res, { end: true })

    proc.on('error', () => {
      cleanup()
      if (!res.headersSent) reject(new ApiError(CODES.STREAM_FAILED, 'yt-dlp process error', 500))
      else { res.destroy(); resolve() }
    })

    proc.on('close', (code) => {
      cleanup()
      if (code !== 0) {
        console.error(`[yt-dlp] stderr:`, ytStderr.slice(0, 500))
        if (!res.headersSent) reject(new ApiError(CODES.STREAM_FAILED, `yt-dlp exited with code ${code}`, 500))
        else { console.error(`[stream] yt-dlp exited ${code} mid-stream`); res.destroy(); resolve() }
      } else resolve()
    })

    res.once('finish', () => { cleanup(); resolve() })
  })
}