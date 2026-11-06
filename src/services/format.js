const STANDARD_HEIGHTS = new Set([144, 240, 360, 480, 720, 1080, 1440, 2160, 4320]);

// Matches raw yt-dlp format IDs like: 139-20, 249-drc, 602, h264_540p_625732-0
const isRawFormatId = (quality) => /^[a-zA-Z0-9]+([_\-][a-zA-Z0-9]+)*$/.test(quality);

export function buildFormatSelector(type, quality) {
  if (quality === 'all') return null;

  if (type === 'audio') {
    if (!quality || quality === 'best') return 'bestaudio[ext=m4a]/bestaudio/best';
    if (quality === 'worst') return 'worstaudio[ext=m4a]/worstaudio/worst';
    const abr = parseInt(quality, 10);
    if (!isNaN(abr) && abr > 0 && !isRawFormatId(quality)) {
      return `bestaudio[abr<=${abr}][ext=m4a]/bestaudio[abr<=${abr}]/bestaudio[ext=m4a]/bestaudio/best`;
    }
    // Raw audio format ID — pass through with fallback
    return `${quality}/bestaudio[ext=m4a]/bestaudio/best`;
  }

  if (!quality || quality === 'best') {
    return 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best';
  }
  if (quality === 'worst') return 'worstvideo+worstaudio/worst[ext=mp4]/worst';

  const n = parseInt(quality, 10);
  if (!isNaN(n) && n > 0 && STANDARD_HEIGHTS.has(n)) {
    return `bestvideo[height<=${n}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=${n}]+bestaudio/best[height<=${n}]/best`;
  }

  // Raw video format ID — pass through, no bestaudio wrapping
  // (the format may already contain audio, e.g. format 18, or be video-only DASH)
  return `${quality}/bestvideo+bestaudio/best`;
}

// Normalize a raw yt-dlp format entry for API response.
const KNOWN_EXTS = new Set(['mp4', 'webm', 'mkv', 'm4a', 'mp3', 'aac', 'opus', 'flac', 'wav', 'ts', '3gp', 'mov', 'avi', 'flv'])

export function normalizeFormat(f) {
  const hasVideo = !!(f.vcodec && f.vcodec !== 'none') || !!(f.video_ext && f.video_ext !== 'none');
  const hasAudio = !!(f.acodec && f.acodec !== 'none') || !!(f.audio_ext && f.audio_ext !== 'none');
  const ext = KNOWN_EXTS.has((f.ext || '').toLowerCase()) ? f.ext : null;
  return {
    format_id: f.format_id || null,
    format_note: f.format_note || null,
    ext,
    container: f.container || null,
    protocol: f.protocol || null,
    vcodec: (f.vcodec && f.vcodec !== 'none') ? f.vcodec : null,
    width: f.width || null,
    height: f.height || null,
    resolution: f.resolution || null,
    fps: f.fps || null,
    dynamic_range: f.dynamic_range || null,
    aspect_ratio: f.aspect_ratio || null,
    vbr: f.vbr || null,
    acodec: (f.acodec && f.acodec !== 'none') ? f.acodec : null,
    abr: f.abr || null,
    asr: f.asr || null,
    audio_channels: f.audio_channels || null,
    tbr: f.tbr || null,
    filesize: f.filesize || f.filesize_approx || null,
    language: f.language || null,
    has_video: hasVideo,
    has_audio: hasAudio,
    has_drm: !!f.has_drm,
    watermarked: f.format_note === 'watermarked',
    no_resume: !!f.no_resume,
    stretched_ratio: f.stretched_ratio || null,
  };
}
