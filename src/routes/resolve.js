import { Router } from 'express';
import { resolveMedia, resolveAllFormats } from '../services/resolver.js';
import { requireUrl, requireType } from '../middleware/validate.js';
import { limitResolve } from '../middleware/rateLimit.js';
import { acquireOrReject } from '../services/concurrency.js';
import { sendError } from '../utils/errors.js';
import { baseUrl } from '../utils/url.js';
import { extractMediaResponse } from '../utils/shape.js'
const router = Router();

async function handleResolve(req, res) {
  const src = req.method === 'POST' ? req.body : req.query;
  const { url, type, quality } = src;

  let release;
  try { release = await acquireOrReject(); } catch (err) { return sendError(res, err); }

  const ac = new AbortController();
  req.once('close', () => ac.abort());

  try {
    // Without both type and quality, return the full format list with stream URLs.
    if (!type || !quality) {
      return res.json(await resolveAllFormats(url, {
        type: type || 'both',
        qualityFilter: quality || null,
        signal: ac.signal,
        baseStreamUrl: baseUrl(req),
      }));
    }

    const raw = await resolveMedia(url, { type, quality, signal: ac.signal });
    const result = extractMediaResponse(raw, type);
    result.url = `${baseUrl(req)}/stream?${new URLSearchParams({ url, type, quality })}`;
    result.urls = null;
    res.json(result);
  } catch (err) {
    sendError(res, err);
  } finally {
    release();
    ac.abort();
  }
}

router.get('/', limitResolve, requireUrl, requireType, handleResolve);
router.post('/', limitResolve, requireUrl, requireType, handleResolve);

export default router;
