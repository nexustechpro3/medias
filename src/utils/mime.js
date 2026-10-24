const VIDEO_MIME = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  mov: 'video/quicktime',
  flv: 'video/x-flv',
  ts: 'video/mp2t',
  m2ts: 'video/mp2t',
  '3gp': 'video/3gpp',
};

const AUDIO_MIME = {
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  flac: 'audio/flac',
  wav: 'audio/wav',
  weba: 'audio/webm',
  webm: 'audio/webm',
};

export function mimeFromExt(ext, type = 'video') {
  if (!ext) return type === 'audio' ? 'audio/mp4' : 'video/mp4';
  const e = ext.toLowerCase().replace(/^\./, '');
  if (type === 'audio') return AUDIO_MIME[e] || 'audio/mp4';
  return VIDEO_MIME[e] || AUDIO_MIME[e] || 'application/octet-stream';
}

export function mimeFromContentType(ct) {
  if (!ct) return null;
  return ct.split(';')[0].trim() || null;
}
