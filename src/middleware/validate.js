import { validateMediaUrl } from '../utils/url.js';
import { ApiError, CODES, sendError } from '../utils/errors.js';

function getParam(req, key) {
  return req.method === 'POST' ? req.body?.[key] : req.query?.[key];
}

function setParam(req, key, value) {
  if (req.method === 'POST') req.body[key] = value;
  else req.query[key] = value;
}

export function requireUrl(req, res, next) {
  const raw = getParam(req, 'url');
  if (!raw) return sendError(res, new ApiError(CODES.BAD_REQUEST, 'Missing required param: url', 400));
  try {
    setParam(req, 'url', validateMediaUrl(raw).href);
  } catch (err) {
    return sendError(res, err);
  }
  next();
}

export function requireType(req, res, next) {
  const type = getParam(req, 'type');
  if (type && !['video', 'audio'].includes(type)) {
    return sendError(res, new ApiError(CODES.INVALID_TYPE, 'type must be "video" or "audio"', 400));
  }
  next();
}

// Quality values are free-form (best/worst/number/format_id) — validate only the type field.
// Format selector construction handles invalid quality gracefully via passthrough.
export function requireQuality(req, res, next) {
  next();
}
