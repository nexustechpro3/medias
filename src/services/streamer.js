import { YTDLP_BIN, POT_ARGS, TIMEOUT_FFMPEG } from '../constants/index.js';
import { spawnStream, killProcess } from './process.js';
import { buildFormatSelector } from './format.js';
import { ApiError, CODES } from '../utils/errors.js';

// Same args minus the WARP proxy, using the YouTube clients that worked direct.
// The URL is always the last argument.
const toDirect = (args) => {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--proxy') { i++; continue; }
    out.push(args[i]);
  }
  out.splice(out.length - 1, 0, '--extractor-args', 'youtube:player_client=web_embedded,tv,mweb');
  return out;
};

const BOT_ERR_RE = /sign in|not a bot|login_required|confirm you/i;
// ffmpeg (used to merge video+audio) can't use SOCKS, so stream through usque's HTTP proxy
const STREAM_PROXY = process.env.STREAM_PROXY || 'http://127.0.0.1:40001';
const swapProxy = (a) => a.map((v, i) => (a[i - 1] === '--proxy' ? STREAM_PROXY : v));
export function streamMedia(url, type, quality, req, res, signal) {
  const format = buildFormatSelector(type, quality) || 'bestvideo+bestaudio/best';
  const args = [
    '--no-warnings', '--no-playlist',
    '--format', format,
    '--no-check-certificates',
    '--socket-timeout', '30',
    ...swapProxy(POT_ARGS),
    '--output', '-',
    url,
  ];

  return new Promise((resolve, reject) => {
    let proc = null;
    let timer = null;
    let done = false;

    const cleanup = () => { clearTimeout(timer); req.off('close', onClose); };
    const onClose = () => killProcess(proc);
    const finish = (fn) => { if (done) return; done = true; cleanup(); fn(); };

    // attempt 1 = WARP (as configured), attempt 2 = direct fallback
    const attempt = (argv, isRetry) => {
      let gotData = false;
      proc = spawnStream(YTDLP_BIN, argv, { signal });
      clearTimeout(timer);
      timer = setTimeout(() => killProcess(proc), TIMEOUT_FFMPEG);

      // Don't pipe until the first byte, so a failed attempt can't end the response early
      proc.stdout.once('data', (chunk) => {
        gotData = true;
        res.write(chunk);
        proc.stdout.pipe(res, { end: true });
      });
      proc.stdout.on('error', () => { });

      proc.on('error', () => {
        finish(() => {
          if (!res.headersSent) reject(new ApiError(CODES.STREAM_FAILED, 'yt-dlp process error', 500));
          else { res.destroy(); resolve(); }
        });
      });

      proc.on('close', (code) => {
        if (done) return;
        if (code !== 0 && !gotData && !isRetry && !signal?.aborted && BOT_ERR_RE.test(proc.getStderr())) {
          console.warn('[stream] WARP attempt blocked — retrying direct');
          return attempt(toDirect(args), true);
        }
        finish(() => {
          if (code !== 0 && !res.headersSent) {
            reject(new ApiError(CODES.STREAM_FAILED, `yt-dlp exited with code ${code}`, 500));
          } else resolve();
        });
      });
    };

    req.once('close', onClose);
    res.on('error', () => killProcess(proc));
    res.once('finish', () => finish(resolve));

    attempt(args, false);
  });
}