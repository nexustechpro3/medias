import { YTDLP_BIN, POT_ARGS, TIMEOUT_FFMPEG, YOUTUBE_PROXY_ARGS } from '../constants/index.js';
import { spawnStream, killProcess } from './process.js';
import { buildFormatSelector } from './format.js';
import { ApiError, CODES } from '../utils/errors.js';

const isYouTube = (url) => /youtube\.com|youtu\.be/i.test(url)
export function streamMedia(url, type, quality, req, res, signal) {
  const format = buildFormatSelector(type, quality) || 'bestvideo+bestaudio/best';
  const args = [
    '--no-warnings', '--no-playlist',
    '--format', format,
    '--no-check-certificates',
    '--socket-timeout', '30',
    ...POT_ARGS,
    ...(isYouTube(url) ? YOUTUBE_PROXY_ARGS : []),
    '--output', '-',
    url,
  ];

  const proc = spawnStream(YTDLP_BIN, args, { signal });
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
      cleanup();
      if (code !== 0 && !res.headersSent) {
        reject(new ApiError(CODES.STREAM_FAILED, `yt-dlp exited with code ${code}`, 500));
      } else resolve();
    });

    res.once('finish', () => { cleanup(); resolve(); });
  });
}
