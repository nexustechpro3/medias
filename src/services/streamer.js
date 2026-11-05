import { YTDLP_BIN, POT_ARGS, TIMEOUT_FFMPEG } from '../constants/index.js';
import { spawnStream, killProcess } from './process.js';
import { buildFormatSelector } from './format.js';
import { ApiError, CODES } from '../utils/errors.js';
import { fetch } from 'undici';

async function proxyDirectUrl(directUrl, res, req, signal) {
  const ac = new AbortController();
  if (signal) signal.addEventListener('abort', () => ac.abort(), { once: true });
  req.once('close', () => ac.abort());

  const upstream = await fetch(directUrl, { signal: ac.signal });
  if (!upstream.ok) throw new ApiError(CODES.UPSTREAM_FAILED, `Upstream returned ${upstream.status}`, 502);

  const ct = upstream.headers.get('content-type');
  if (ct && !res.headersSent) res.setHeader('Content-Type', ct);

  for await (const chunk of upstream.body) {
    if (!res.writable) break;
    res.write(chunk);
  }
  res.end();
}

export async function streamMedia(url, type, quality, req, res, signal, directUrl = null) {
  if (directUrl) {
    return proxyDirectUrl(directUrl, res, req, signal);
  }

  const format = buildFormatSelector(type, quality) || 'bestvideo+bestaudio/best';
  const args = [
    '--no-warnings', '--no-playlist',
    '--format', format, '--no-check-certificates',
    '--socket-timeout', '30',
    ...POT_ARGS,
    '-o', '-',
    url,
  ];

  const proc = spawnStream(YTDLP_BIN, args, { signal });
  let ytStderr = ''
  proc.stderr.on('data', (d) => { ytStderr += d.toString() })
  const timer = setTimeout(() => killProcess(proc), TIMEOUT_FFMPEG);

  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); req.off('close', onClose); };
    const onClose = () => killProcess(proc);
    req.once('close', onClose);

    proc.stdout.on('error', () => { });
    res.on('error', () => killProcess(proc));
    proc.stdout.pipe(res, { end: true });

    proc.on('error', () => {
      cleanup();
      if (!res.headersSent) reject(new ApiError(CODES.STREAM_FAILED, 'yt-dlp process error', 500));
      else { res.destroy(); resolve(); }
    });

    proc.on('close', (code) => {
      cleanup()
      if (code !== 0) {
        console.error(`[yt-dlp] stderr:`, ytStderr.slice(0, 500))
        if (!res.headersSent) reject(new ApiError(CODES.STREAM_FAILED, `yt-dlp exited with code ${code}`, 500))
        else { console.error(`[stream] yt-dlp exited ${code} mid-stream`); res.destroy(); resolve() }
      } else resolve()
    })

    res.once('finish', () => { cleanup(); resolve(); });
  });
}