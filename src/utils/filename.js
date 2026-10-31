// Sanitize a title for use in Content-Disposition filename
export function sanitizeFilename(name) {
  if (!name) return 'media';
  return name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200) || 'media';
}

// Build a safe Content-Disposition header value (RFC 5987 for non-ASCII)
export function contentDisposition(filename, disposition = 'attachment') {
  const safe = sanitizeFilename(filename);
  // ASCII-only fast path.
  if (/^[\x20-\x7e]+$/.test(safe)) {
    const escaped = safe.replace(/"/g, '\\"');
    return `${disposition}; filename="${escaped}"`;
  }
  // RFC 5987 encoding for non-ASCII
  const encoded = encodeURIComponent(safe).replace(/'/g, '%27');
  const ascii = safe.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '\\"');
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
