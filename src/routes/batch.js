import { Router } from 'express';
import { resolveMedia } from '../services/resolver.js';
import { globalSemaphore } from '../services/concurrency.js';
import { limitBatch } from '../middleware/rateLimit.js';
import { MAX_BATCH, BATCH_CONCURRENCY } from '../constants/index.js';
import { sendError, ApiError, CODES } from '../utils/errors.js';
import { validateMediaUrl } from '../utils/url.js';
import { baseUrl } from '../utils/url.js';
import { extractMediaResponse } from '../utils/shape.js'

const router = Router();

router.post('/', limitBatch, async (req, res) => {
  const { urls, type = 'video', quality = 'best' } = req.body || {};

  if (!Array.isArray(urls) || urls.length === 0)
    return sendError(res, new ApiError(CODES.BAD_REQUEST, 'Body must include a non-empty "urls" array', 400));
  if (urls.length > MAX_BATCH)
    return sendError(res, new ApiError(CODES.BAD_REQUEST, `Max ${MAX_BATCH} URLs per batch request`, 400));
  if (!['video', 'audio'].includes(type))
    return sendError(res, new ApiError(CODES.INVALID_TYPE, 'type must be "video" or "audio"', 400));

  const invalid = urls.filter((u) => { try { validateMediaUrl(u); return false; } catch { return true; } });
  if (invalid.length)
    return sendError(res, new ApiError(CODES.INVALID_URL, `Invalid URLs: ${invalid.join(', ')}`, 400));

  const base = baseUrl(req);

  const processOne = (url) => globalSemaphore.run(async () => {
    try {
      const raw = await resolveMedia(url, { type, quality });
      const result = extractMediaResponse(raw, type);
      result.url = `${base}/stream?${new URLSearchParams({ url, type, quality })}`;
      result.urls = null;
      return { url_input: url, ...result };
    } catch (err) {
      return { url_input: url, success: false, error: { code: err.code || CODES.EXTRACTION_FAILED, message: err.message } };
    }
  });

  // Process in chunks of BATCH_CONCURRENCY
  const results = [];
  for (let i = 0; i < urls.length; i += BATCH_CONCURRENCY) {
    const chunk = await Promise.all(urls.slice(i, i + BATCH_CONCURRENCY).map(processOne));
    results.push(...chunk);
  }

  const succeeded = results.filter((r) => r.success).length;
  res.json({ success: true, total: urls.length, succeeded, failed: urls.length - succeeded, results });
});

export default router;
