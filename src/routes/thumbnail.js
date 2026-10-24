import { Router } from 'express';
import { request as undiciRequest } from 'undici';
import { resolveInfo } from '../services/resolver.js';
import { requireUrl } from '../middleware/validate.js';
import { limitInfo } from '../middleware/rateLimit.js';
import { acquireOrReject } from '../services/concurrency.js';
import { sendError, ApiError, CODES } from '../utils/errors.js';
import { validateProxyUrl } from '../utils/url.js';
import { TIMEOUT_HTTP } from '../constants/index.js';

const router = Router();

router.get('/', limitInfo, requireUrl, async (req, res) => {
  const { url } = req.query;

  let release;
  try { release = await acquireOrReject(); } catch (err) { return sendError(res, err); }

  const ac = new AbortController();
  req.once('close', () => ac.abort());

  try {
    const raw = await resolveInfo(url, { signal: ac.signal });
    const thumbUrl = raw.thumbnail || raw.thumbnails?.at(-1)?.url;
    if (!thumbUrl) throw new ApiError(CODES.NOT_FOUND, 'No thumbnail available for this URL', 404);

    validateProxyUrl(thumbUrl);

    const { statusCode, headers, body } = await undiciRequest(thumbUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: ac.signal,
      bodyTimeout: TIMEOUT_HTTP,
      headersTimeout: TIMEOUT_HTTP,
    });

    if (statusCode >= 400) {
      body.destroy();
      throw new ApiError(CODES.UPSTREAM_FAILED, `Thumbnail upstream returned ${statusCode}`, 502);
    }

    res.setHeader('Content-Type', headers['content-type'] || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (headers['content-length']) res.setHeader('Content-Length', headers['content-length']);
    req.once('close', () => body.destroy());
    body.pipe(res);
  } catch (err) {
    sendError(res, err);
  } finally {
    release();
    ac.abort();
  }
});

export default router;
