export const CODES = {
  INVALID_URL: 'INVALID_URL',
  INVALID_TYPE: 'INVALID_TYPE',
  INVALID_QUALITY: 'INVALID_QUALITY',
  MEDIA_NOT_FOUND: 'MEDIA_NOT_FOUND',
  FORMAT_NOT_AVAILABLE: 'FORMAT_NOT_AVAILABLE',
  EXTRACTION_FAILED: 'EXTRACTION_FAILED',
  UPSTREAM_FAILED: 'UPSTREAM_FAILED',
  UPSTREAM_TIMEOUT: 'UPSTREAM_TIMEOUT',
  STREAM_FAILED: 'STREAM_FAILED',
  PROCESS_TIMEOUT: 'PROCESS_TIMEOUT',
  RATE_LIMITED: 'RATE_LIMITED',
  SERVER_BUSY: 'SERVER_BUSY',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  PRIVATE_CONTENT: 'PRIVATE_CONTENT',
  UNSUPPORTED_URL: 'UNSUPPORTED_URL',
  NOT_FOUND: 'NOT_FOUND',
  BAD_REQUEST: 'BAD_REQUEST',
  SSRF_BLOCKED: 'SSRF_BLOCKED',
};

export class ApiError extends Error {
  constructor(code, message, status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function errJson(code, message) {
  return { success: false, error: { code, message } };
}

export function sendError(res, err) {
  if (res.headersSent) return;
  if (err instanceof ApiError) {
    return res.status(err.status).json(errJson(err.code, err.message));
  }
  const mapped = mapYtDlpError(err?.message || String(err));
  res.status(mapped.status).json(errJson(mapped.code, mapped.message));
}

// Map raw yt-dlp error strings to ApiError
export function mapYtDlpError(msg) {
  const m = msg || '';
  if (m.includes('Unsupported URL') || m.includes('Unable to extract') || m.includes('No video formats') || m.includes('is not a valid URL'))
    return new ApiError(CODES.UNSUPPORTED_URL, 'URL not supported by any extractor', 422);
  if (m.includes('Sign in') || m.includes('login required') || m.includes('Log in') || m.includes('Please log in'))
    return new ApiError(CODES.AUTH_REQUIRED, 'Content requires authentication', 403);
  if (m.includes('Private video') || m.includes('This video is private') || m.includes('members-only') || m.includes('subscriber'))
    return new ApiError(CODES.PRIVATE_CONTENT, 'Content is private or members-only', 403);
  if (m.includes('not available') || m.includes('no longer available') || m.includes('been removed') || m.includes('does not exist') || m.includes('HTTP Error 404') || m.includes('[404]'))
    return new ApiError(CODES.MEDIA_NOT_FOUND, 'Content not found or no longer available', 404);
  if (m.includes('HTTP Error 403') || m.includes('403 Forbidden'))
    return new ApiError(CODES.UPSTREAM_FAILED, 'Platform denied access', 403);
  if (m.includes('Premieres in') || m.includes('This live event will begin') || m.includes('scheduled'))
    return new ApiError(CODES.MEDIA_NOT_FOUND, 'Content not yet available (premiere/scheduled)', 422);
  if (m.includes('timed out') || m.includes('timeout'))
    return new ApiError(CODES.PROCESS_TIMEOUT, 'Request timed out', 504);
  if (m.includes('Requested format is not available') || m.includes('No video formats found'))
    return new ApiError(CODES.FORMAT_NOT_AVAILABLE, 'Requested format is not available', 404)
  if (m.includes('confirm your age') || m.includes('age-restricted') || m.includes('age restricted'))
    return new ApiError(CODES.AUTH_REQUIRED, 'Content is age-restricted', 403)
  if (m.includes('not available in your country') || m.includes('geo') || m.includes('blocked in your country'))
    return new ApiError(CODES.MEDIA_NOT_FOUND, 'Content is not available in this region', 451)
  return new ApiError(CODES.EXTRACTION_FAILED, 'Media extraction failed', 500);
}
