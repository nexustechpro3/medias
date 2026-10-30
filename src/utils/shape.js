import { normalizeFormat } from '../services/format.js'

// ─── Sub-object shapers ───────────────────────────────────────────────────────

const shapeThumbnail = (t) => Object.fromEntries(Object.entries({
    id: t.id ?? null,
    url: t.url ?? null,
    ext: t.ext ?? null,
    width: t.width ?? null,
    height: t.height ?? null,
    resolution: t.resolution ?? null,
    filesize: t.filesize ?? null,
    preference: t.preference ?? null,
}).filter(([, v]) => v !== null))

const shapeChapter = (c) => Object.fromEntries(Object.entries({
    start_time: c.start_time ?? null,
    end_time: c.end_time ?? null,
    title: c.title ?? null,
}).filter(([, v]) => v !== null))

const shapeHeatmap = (h) => Object.fromEntries(Object.entries({
    start_time: h.start_time ?? null,
    end_time: h.end_time ?? null,
    value: h.value ?? null,
}).filter(([, v]) => v !== null))

const shapeComment = (c) => Object.fromEntries(Object.entries({
    id: c.id ?? null,
    text: c.text ?? null,
    html: c.html ?? null,
    author: c.author ?? null,
    author_id: c.author_id ?? null,
    author_url: c.author_url ?? null,
    author_thumbnail: c.author_thumbnail ?? null,
    author_is_verified: c.author_is_verified ?? null,
    author_is_uploader: c.author_is_uploader ?? null,
    parent: c.parent ?? null,
    timestamp: c.timestamp ?? null,
    like_count: c.like_count ?? null,
    dislike_count: c.dislike_count ?? null,
    is_favorited: c.is_favorited ?? null,
    is_pinned: c.is_pinned ?? null,
    start_time: c.start_time ?? null,
    end_time: c.end_time ?? null,
}).filter(([, v]) => v !== null))

const shapeSubtitles = (subs) => Object.fromEntries(
    Object.entries(subs).map(([lang, formats]) => [
        lang,
        formats.map((s) => Object.fromEntries(Object.entries({
            url: s.url ?? null,
            data: s.data ?? null,
            ext: s.ext ?? null,
            name: s.name ?? null,
        }).filter(([, v]) => v !== null))),
    ])
)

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

// ─── Core metadata shaper ────────────────────────────────────────────────────

export function shapeInfo(raw, { baseStreamUrl, url, fmts } = {}) {
    const base = Object.fromEntries(Object.entries({
        id: raw.id ?? null,
        display_id: raw.display_id ?? null,
        title: raw.title ?? null,
        alt_title: raw.alt_title ?? null,
        description: raw.description ?? null,
        thumbnail: raw.thumbnail ?? null,
        thumbnails: raw.thumbnails?.length ? raw.thumbnails.map(shapeThumbnail) : null,
        duration: raw.duration ?? null,
        duration_string: raw.duration_string ?? null,
        upload_date: raw.upload_date ?? null,
        timestamp: raw.timestamp ?? null,
        release_date: raw.release_date ?? null,
        release_timestamp: raw.release_timestamp ?? null,
        release_year: raw.release_year ?? null,
        modified_date: raw.modified_date ?? null,
        modified_timestamp: raw.modified_timestamp ?? null,
        uploader: raw.uploader ?? null,
        uploader_id: raw.uploader_id ?? null,
        uploader_url: raw.uploader_url ?? null,
        creators: raw.creators ?? null,
        channel: raw.channel ?? null,
        channel_id: raw.channel_id ?? null,
        channel_url: raw.channel_url ?? null,
        channel_follower_count: raw.channel_follower_count ?? null,
        channel_is_verified: raw.channel_is_verified ?? null,
        location: raw.location ?? null,
        language: raw.language ?? null,
        view_count: raw.view_count ?? null,
        concurrent_view_count: raw.concurrent_view_count ?? null,
        like_count: raw.like_count ?? null,
        dislike_count: raw.dislike_count ?? null,
        repost_count: raw.repost_count ?? null,
        save_count: raw.save_count ?? null,
        comment_count: raw.comment_count ?? null,
        average_rating: raw.average_rating ?? null,
        age_limit: raw.age_limit ?? null,
        tags: raw.tags ?? null,
        categories: raw.categories ?? null,
        cast: raw.cast ?? null,
        genres: raw.genres ?? null,
        license: raw.license ?? null,
        direct: raw.direct ?? null,
        is_live: raw.is_live ?? null,
        was_live: raw.was_live ?? null,
        live_status: raw.live_status ?? null,
        start_time: raw.start_time ?? null,
        end_time: raw.end_time ?? null,
        availability: raw.availability ?? null,
        media_type: raw.media_type ?? null,
        playable_in_embed: raw.playable_in_embed ?? null,
        chapters: raw.chapters?.length ? raw.chapters.map(shapeChapter) : null,
        heatmap: raw.heatmap?.length ? raw.heatmap.map(shapeHeatmap) : null,
        comments: raw.comments?.length ? raw.comments.map(shapeComment) : null,
        subtitles: raw.subtitles ? shapeSubtitles(raw.subtitles) : null,
        automatic_captions: raw.automatic_captions ? Object.keys(raw.automatic_captions) : null,
        series: raw.series ?? null,
        series_id: raw.series_id ?? null,
        season: raw.season ?? null,
        season_number: raw.season_number ?? null,
        season_id: raw.season_id ?? null,
        episode: raw.episode ?? null,
        episode_number: raw.episode_number ?? null,
        episode_id: raw.episode_id ?? null,
        chapter: raw.chapter ?? null,
        chapter_number: raw.chapter_number ?? null,
        chapter_id: raw.chapter_id ?? null,
        track: raw.track ?? null,
        track_number: raw.track_number ?? null,
        track_id: raw.track_id ?? null,
        artists: raw.artists ?? null,
        composers: raw.composers ?? null,
        album: raw.album ?? null,
        album_type: raw.album_type ?? null,
        album_artists: raw.album_artists ?? null,
        disc_number: raw.disc_number ?? null,
        section_start: raw.section_start ?? null,
        section_end: raw.section_end ?? null,
        rows: raw.rows ?? null,
        columns: raw.columns ?? null,
        playlist_count: raw.playlist_count ?? null,
        platform: raw.extractor_key ?? raw.extractor ?? null,
        webpage_url: raw.webpage_url ?? null,
    }).filter(([, v]) => v !== null))

    if (fmts && baseStreamUrl && url) {
        base.formats = fmts.map((f) => {
            const normalized = normalizeFormat(f)
            normalized.url = `${baseStreamUrl}/stream?${new URLSearchParams({
                url,
                type: streamType(f),
                quality: f.format_id,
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