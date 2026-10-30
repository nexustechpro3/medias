import { Router } from 'express';
import { resolveInfo } from '../services/resolver.js';
import { requireUrl } from '../middleware/validate.js';
import { limitInfo } from '../middleware/rateLimit.js';
import { acquireOrReject } from '../services/concurrency.js';
import { sendError } from '../utils/errors.js';
import { extractInfoResponse } from '../utils/shape.js';

const router = Router();

router.get('/', limitInfo, requireUrl, async (req, res) => {
  const { url } = req.query;

  let release;
  try { release = await acquireOrReject(); } catch (err) { return sendError(res, err); }

  const ac = new AbortController();
  req.once('close', () => ac.abort());

  try {
    res.json(extractInfoResponse(await resolveInfo(url, { signal: ac.signal })));
  } catch (err) {
    sendError(res, err);
  } finally {
    release();
    ac.abort();
  }
});

export default router;
