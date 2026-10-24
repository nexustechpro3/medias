import { Router } from 'express';
import { resolveFormats } from '../services/resolver.js';
import { normalizeFormat } from '../services/format.js';
import { requireUrl } from '../middleware/validate.js';
import { limitInfo } from '../middleware/rateLimit.js';
import { acquireOrReject } from '../services/concurrency.js';
import { sendError } from '../utils/errors.js';

const router = Router();

router.get('/', limitInfo, requireUrl, async (req, res) => {
  const { url } = req.query;

  let release;
  try { release = await acquireOrReject(); } catch (err) { return sendError(res, err); }

  const ac = new AbortController();
  req.once('close', () => ac.abort());

  try {
    const raw = await resolveFormats(url, { signal: ac.signal });
    res.json({
      success: true,
      title: raw.title || null,
      platform: raw.extractor_key || raw.extractor || null,
      webpage_url: raw.webpage_url || null,
      formats: (raw.formats || []).map(normalizeFormat),
    });
  } catch (err) {
    sendError(res, err);
  } finally {
    release();
    ac.abort();
  }
});

export default router;
