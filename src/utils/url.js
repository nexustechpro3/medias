import { ALLOWED_SCHEMES, PRIVATE_IP_RE } from '../constants/index.js';
import { ApiError, CODES } from './errors.js';

export function validateMediaUrl(raw) {
  const cleaned = cleanUrl(raw);
  let parsed;
  try { parsed = new URL(cleaned); } catch {
    throw new ApiError(CODES.INVALID_URL, 'Invalid URL', 400);
  }
  if (!ALLOWED_SCHEMES.has(parsed.protocol)) {
    throw new ApiError(CODES.INVALID_URL, 'URL must use http or https', 400);
  }
  if (PRIVATE_IP_RE.test(parsed.hostname)) {
    throw new ApiError(CODES.SSRF_BLOCKED, 'URL targets a private or reserved address', 400);
  }
  return parsed;
}

// Validate a URL that came from an external service (CDN URLs for proxying)
export function validateProxyUrl(raw) {
  let parsed;
  try { parsed = new URL(raw); } catch {
    throw new ApiError(CODES.UPSTREAM_FAILED, 'Upstream returned an invalid URL', 502);
  }
  if (!ALLOWED_SCHEMES.has(parsed.protocol)) {
    throw new ApiError(CODES.UPSTREAM_FAILED, 'Upstream URL has unexpected protocol', 502);
  }
  if (PRIVATE_IP_RE.test(parsed.hostname)) {
    throw new ApiError(CODES.SSRF_BLOCKED, 'Upstream URL targets a private address', 502);
  }
  return parsed;
}

// Extract the public base URL correctly even behind a reverse proxy
export function baseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost';
  return `${proto}://${host}`;
}

export function cleanUrl(raw) {
  let url = raw.trim()
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/^<|>$/g, '')
    .replace(/^\[.*?\]\((.+)\)$/, '$1')
    .replace(/^\((.+)\)$/, '$1')
    .replace(/^["']|["']$/g, '');
  try { url = decodeURIComponent(url); } catch { }
  return url.replace(/ /g, '%20').trim();
}
