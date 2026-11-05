import { YTDLP_BIN, POT_ARGS, TIMEOUT_FFMPEG } from '../constants/index.js';
import { spawnStream, killProcess } from './process.js';
import { buildFormatSelector } from './format.js';
import { ApiError, CODES } from '../utils/errors.js';
import { YTDLP_BIN, FFMPEG_BIN, POT_ARGS, TIMEOUT_FFMPEG } from '../constants/index.js'
export function streamMedia(url, type, quality, req, res, signal) {
  const format = buildFormatSelector(type, quality) || 'bestvideo+bestaudio/best'
  const ytArgs = [
    '--no-warnings', '--no-playlist',
    '--format', format,
    '--socket-timeout', '30',
    ...POT_ARGS,
    '-o', '-',
    url,
  ]
  const ffArgs = [
    '-i', 'pipe:0',
    '-c:v', 'copy',
    '-c:a', 'copy',
    '-movflags', 'frag_keyframe+empty_moov',
    '-f', type === 'audio' ? 'adts' : 'mp4',
    'pipe:1',
  ]

  const yt = spawnStream(YTDLP_BIN, ytArgs, { signal })
  const ff = spawnStream(FFMPEG_BIN, ffArgs, { signal })
  yt.stdout.pipe(ff.stdin)

  const timer = setTimeout(() => { killProcess(yt); killProcess(ff) }, TIMEOUT_FFMPEG)

  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); req.off('close', onClose) }
    const onClose = () => { killProcess(yt); killProcess(ff) }
    req.once('close', onClose)

    ff.stdout.on('error', () => { })
    res.on('error', () => { killProcess(yt); killProcess(ff) })
    ff.stdout.pipe(res, { end: true })

    ff.on('error', () => {
      cleanup()
      if (!res.headersSent) reject(new ApiError(CODES.STREAM_FAILED, 'ffmpeg process error', 500))
      else { res.destroy(); resolve() }
    })

    ff.on('close', (code) => {
      cleanup()
      if (code !== 0) {
        if (!res.headersSent) reject(new ApiError(CODES.STREAM_FAILED, `stream process exited with code ${code}`, 500))
        else { console.error(`[stream] ffmpeg exited with code ${code} mid-stream`); res.destroy(); resolve() }
      } else resolve()
    })

    res.once('finish', () => { cleanup(); resolve() })
  })
}
