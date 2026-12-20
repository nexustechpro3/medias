import { spawn } from 'child_process';
import { YTDLP_BIN, FFMPEG_BIN, POT_ARGS, TIMEOUT_FFMPEG } from '../constants/index.js';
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

// Strip video, keep the audio track untouched, output fragmented mp4 (streamable, no seeking needed).
// aac_adtstoasc: HLS delivers ADTS AAC, which mp4 can't hold without it (a no-op for already-mp4 input)
const AUDIO_FFMPEG_ARGS = [
  '-hide_banner', '-loglevel', 'error',
  '-i', 'pipe:0', '-vn', '-c:a', 'copy', '-bsf:a', 'aac_adtstoasc',
  '-movflags', '+frag_keyframe+empty_moov+default_base_moof',
  '-f', 'mp4', 'pipe:1',
];

export function streamMedia(url, type, quality, req, res, signal) {
  const isAudio = type === 'audio';
  let format = buildFormatSelector(type, quality) || 'bestvideo+bestaudio/best';
  // Some clients offer no audio-only formats; fall back to a small muxed one and strip the video
  if (isAudio) format = format.replace(/\/best$/, '/best[height<=360]/best');

  const args = [
    '--no-warnings', '--no-playlist',
    '--format', format,
    '--no-check-certificates',
    '--socket-timeout', '30',
    ...swapProxy(POT_ARGS),
    '--output', '-',
    url,
  ];
  const tries = [args, args, toDirect(args)]; // WARP, WARP again, direct

  return new Promise((resolve, reject) => {
    let proc = null;
    let ff = null;
    let timer = null;
    let done = false;

    const onClose = () => { killProcess(proc); killProcess(ff); };
    const cleanup = () => { clearTimeout(timer); req.off('close', onClose); };
    const finish = (fn) => { if (done) return; done = true; cleanup(); fn(); };

    const attempt = (argv, n) => {
      let gotData = false;
      proc = spawnStream(YTDLP_BIN, argv, { signal });
      clearTimeout(timer);
      timer = setTimeout(() => killProcess(proc), TIMEOUT_FFMPEG);

      // Don't pipe until the first byte, so a failed attempt can't end the response early
      proc.stdout.once('data', (chunk) => {
        gotData = true;
        if (isAudio) {
          ff = spawn(FFMPEG_BIN, AUDIO_FFMPEG_ARGS, { stdio: ['pipe', 'pipe', 'ignore'] });
          ff.stdin.on('error', () => { });
          ff.stdout.on('error', () => { });
          ff.on('close', () => finish(resolve));
          ff.stdin.write(chunk);
          proc.stdout.pipe(ff.stdin);
          ff.stdout.pipe(res);
        } else {
          res.write(chunk);
          proc.stdout.pipe(res, { end: true });
        }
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
        const err = proc.getStderr();
        if (code !== 0 && !gotData && n < tries.length - 1 && !signal?.aborted && BOT_ERR_RE.test(err)) {
          console.warn(`[stream] attempt ${n + 1} blocked — retrying`);
          return attempt(tries[n + 1], n + 1);
        }
        if (code !== 0) {
          const last = err.trim().split('\n').filter(Boolean).pop() || '';
          console.error(`[stream] attempt ${n + 1} exit ${code}: ${last.slice(0, 200)}`);
        }
        if (isAudio && gotData) return; // ffmpeg's close handler finishes the response
        finish(() => {
          if (code !== 0 && !res.headersSent) {
            reject(new ApiError(CODES.STREAM_FAILED, `yt-dlp exited with code ${code}`, 500));
          } else resolve();
        });
      });
    };

    req.once('close', onClose);
    res.on('error', onClose);
    res.once('finish', () => finish(resolve));

    attempt(tries[0], 0);
  });
}