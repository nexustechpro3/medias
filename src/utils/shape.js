import { normalizeFormat } from '../services/format.js'

// ─── Format type classifiers ──────────────────────────────────────────────────

export const isVideo = (f) =>
    (f.vcodec && f.vcodec !== 'none') ||
    (f.video_ext && f.video_ext !== 'none')

export const isAudioOnly = (f) =>
    !isVideo(f) &&
    ((f.acodec && f.acodec !== 'none') ||
        (f.audio_ext && f.audio_ext !== 'none'))

export const isUnknown = (f) =>
    !isVideo(f) && !isAudioOnly(f) && !!f.url

export const streamType = (f) => (isAudioOnly(f) ? 'audio' : 'video')

export const normalizeFormats = (raw) =>
    raw.formats?.length
        ? raw.formats
        : raw.url
            ? [{ ...raw, format_id: raw.format_id ?? '0', url: raw.url }]
            : []

// ─── Best thumbnail picker ────────────────────────────────────────────────────

const bestThumbnail = (thumbnails) => {
    if (!thumbnails?.length) return null
    const sorted = [...thumbnails]
        .filter((t) => t.url)
        .sort((a, b) => (b.preference ?? 0) - (a.preference ?? 0))
    return sorted[0]?.url ?? null
}

// ─── Chapter shaper ───────────────────────────────────────────────────────────

const shapeChapter = (c) => Object.fromEntries(Object.entries({
    start_time: c.start_time ?? null,
    end_time: c.end_time ?? null,
    title: c.title ?? null,
}).filter(([, v]) => v !== null))

// ─── Core metadata shaper ────────────────────────────────────────────────────

export function shapeInfo(raw, { baseStreamUrl, url, fmts } = {}) {
    const base = Object.fromEntries(Object.entries({
        id: raw.id ?? null,
        title: raw.title ?? null,
        description: raw.description ?? null,
        thumbnail: raw.thumbnail ?? bestThumbnail(raw.thumbnails),
        duration: raw.duration ?? null,
        duration_string: raw.duration_string ?? null,
        upload_date: raw.upload_date ?? null,
        timestamp: raw.timestamp ?? null,
        uploader: raw.uploader ?? null,
        uploader_url: raw.uploader_url ?? null,
        channel: raw.channel ?? null,
        channel_url: raw.channel_url ?? null,
        channel_follower_count: raw.channel_follower_count ?? null,
        channel_is_verified: raw.channel_is_verified ?? null,
        view_count: raw.view_count ?? null,
        like_count: raw.like_count ?? null,
        comment_count: raw.comment_count ?? null,
        tags: raw.tags ?? null,
        categories: raw.categories ?? null,
        is_live: raw.is_live ?? null,
        was_live: raw.was_live ?? null,
        live_status: raw.live_status ?? null,
        availability: raw.availability ?? null,
        age_limit: raw.age_limit ?? null,
        language: raw.language ?? null,
        release_year: raw.release_year ?? null,
        media_type: raw.media_type ?? null,
        playable_in_embed: raw.playable_in_embed ?? null,
        chapters: raw.chapters?.length ? raw.chapters.map(shapeChapter) : null,
        automatic_captions: raw.automatic_captions ? Object.keys(raw.automatic_captions) : null,
        series: raw.series ?? null,
        season: raw.season ?? null,
        season_number: raw.season_number ?? null,
        episode: raw.episode ?? null,
        episode_number: raw.episode_number ?? null,
        track: raw.track ?? null,
        artists: raw.artists ?? null,
        album: raw.album ?? null,
        platform: raw.extractor_key ?? raw.extractor ?? null,
        webpage_url: raw.webpage_url ?? null,
    }).filter(([, v]) => v !== null))

    if (fmts && baseStreamUrl && url) {
        base.formats = fmts.map((f) => {
            const normalized = normalizeFormat(f)
            normalized.stream_url = `${baseStreamUrl}/stream?${new URLSearchParams({
                url,
                type: streamType(f),
                quality: f.format_id,
                ...(f.url ? { direct_url: f.url } : {}),
            })}`
            return Object.fromEntries(Object.entries(normalized).filter(([, v]) => v !== null))
        })
    }

    return base
}

// ─── Response shapers ─────────────────────────────────────────────────────────

export function extractInfoResponse(raw) {
    return { success: true, ...shapeInfo(raw) }
}

export function extractMediaResponse(raw) {
    const directUrl = raw.url ?? null
    const splitUrls = !directUrl && raw.requested_formats?.length
        ? raw.requested_formats.map((f) => Object.fromEntries(Object.entries({
            url: f.url ?? null,
            ext: f.ext ?? null,
            resolution: f.resolution ?? null,
            vcodec: f.vcodec && f.vcodec !== 'none' ? f.vcodec : null,
            acodec: f.acodec && f.acodec !== 'none' ? f.acodec : null,
            filesize: f.filesize || f.filesize_approx || null,
        }).filter(([, v]) => v !== null)))
        : null
    return {
        success: true,
        ...shapeInfo(raw),
        url: directUrl,
        urls: splitUrls,
        is_split: !!splitUrls,
        ext: raw.ext ?? null,
        resolution: raw.resolution ?? null,
        filesize: raw.filesize || raw.filesize_approx || null,
    }
}