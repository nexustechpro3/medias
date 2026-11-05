import { Router } from 'express';
import { streamMedia } from '../services/streamer.js';
import { requireUrl, requireType } from '../middleware/validate.js';
import { limitStream } from '../middleware/rateLimit.js';
import { acquireOrReject } from '../services/concurrency.js';
import { sendError } from '../utils/errors.js';
import { mimeFromExt } from '../utils/mime.js';
import { contentDisposition } from '../utils/filename.js';

const router = Router();

router.get('/', limitStream, requireUrl, requireType, async (req, res) => {
  const { url, type = 'video', quality = 'best', direct_url } = req.query;

  let release;
  try { release = await acquireOrReject(); } catch (err) { return sendError(res, err); }

  const ac = new AbortController();
  req.once('close', () => ac.abort());

  try {
    const ext = type === 'audio' ? 'm4a' : 'mp4';
    res.setHeader('Content-Type', mimeFromExt(ext, type));
    res.setHeader('Content-Disposition', contentDisposition(`media.${ext}`));
    await streamMedia(url, type, quality, req, res, ac.signal, direct_url || null);
  } catch (err) {
    sendError(res, err);
  } finally {
    release();
    ac.abort();
  }
});

export default router;