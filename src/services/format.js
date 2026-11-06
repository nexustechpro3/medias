// Build a yt-dlp format selector string from type + quality params.
export function buildFormatSelector(type, quality) {
  if (quality === 'all') return null;

  if (type === 'audio') {
    const abr = parseInt(quality, 10);
    if (!isNaN(abr) && abr > 0) {
      return `bestaudio[abr<=${abr}][ext=m4a]/bestaudio[abr<=${abr}]/bestaudio[ext=m4a]/bestaudio/best`;
    }
    if (quality === 'worst') return 'worstaudio[ext=m4a]/worstaudio/worst';
    return 'bestaudio[ext=m4a]/bestaudio/best';
  }

  // Video
  if (!quality || quality === 'best') {
    return 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best';
  }
  if (quality === 'worst') return 'worstvideo+worstaudio/worst[ext=mp4]/worst';

  const height = parseInt(quality, 10);
  if (!isNaN(height) && height > 0) {
    return `bestvideo[height<=${height}][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=${height}]+bestaudio/best[height<=${height}]/best`;
  }
  // Raw format_id passthrough
  return quality;
}

// Normalize a raw yt-dlp format entry for API response.
export function normalizeFormat(f) {
  const hasVideo = !!(f.vcodec && f.vcodec !== 'none');
  const hasAudio = !!(f.acodec && f.acodec !== 'none');
  return {
    format_id: f.format_id || null,
    format_note: f.format_note || null,
    ext: f.ext || null,
    container: f.container || null,
    protocol: f.protocol || null,
    vcodec: hasVideo ? f.vcodec : null,
    width: f.width || null,
    height: f.height || null,
    resolution: f.resolution || null,
    fps: f.fps || null,
    dynamic_range: f.dynamic_range || null,
    aspect_ratio: f.aspect_ratio || null,
    vbr: f.vbr || null,
    acodec: hasAudio ? f.acodec : null,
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
