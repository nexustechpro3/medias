import { Router } from 'express';
import { streamMedia } from '../services/streamer.js';
import { requireUrl } from '../middleware/validate.js';
import { limitStream } from '../middleware/rateLimit.js';
import { acquireOrReject } from '../services/concurrency.js';
import { sendError } from '../utils/errors.js';
import { mimeFromExt } from '../utils/mime.js';
import { contentDisposition } from '../utils/filename.js';

const router = Router();

// Convenience alias for /stream?type=audio
router.get('/', limitStream, requireUrl, async (req, res) => {
  const { url, quality = 'best' } = req.query;

  let release;
  try { release = await acquireOrReject(); } catch (err) { return sendError(res, err); }

  const ac = new AbortController();
  req.once('close', () => ac.abort());

  try {
    res.setHeader('Content-Type', mimeFromExt('m4a', 'audio'));
    res.setHeader('Content-Disposition', contentDisposition('audio.m4a'));
    await streamMedia(url, 'audio', quality, req, res, ac.signal);
  } catch (err) {
    sendError(res, err);
  } finally {
    release();
    ac.abort();
  }
});

export default router;
