import { normalizeFormat } from '../services/format.js'

// ─── Response shapers ─────────────────────────────────────────────────────────

export function shapeInfo(raw, { baseStreamUrl, url, fmts, streamType } = {}) {
    const base = {
        id: raw.id ?? null,
        title: raw.title ?? null,
        alt_title: raw.alt_title ?? null,
        description: raw.description ?? null,
        thumbnail: raw.thumbnail ?? null,
        thumbnails: (raw.thumbnails ?? []).map((t) => ({ url: t.url, width: t.width ?? null, height: t.height ?? null })),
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
        location: raw.location ?? null,
        is_live: raw.is_live ?? null,
        was_live: raw.was_live ?? null,
        live_status: raw.live_status ?? null,
        availability: raw.availability ?? null,
        media_type: raw.media_type ?? null,
        playable_in_embed: raw.playable_in_embed ?? null,
        chapters: raw.chapters ?? null,
        heatmap: raw.heatmap ?? null,
        subtitles: raw.subtitles ? Object.keys(raw.subtitles) : null,
        automatic_captions: raw.automatic_captions ? Object.keys(raw.automatic_captions) : null,
        series: raw.series ?? null,
        series_id: raw.series_id ?? null,
        season: raw.season ?? null,
        season_number: raw.season_number ?? null,
        episode: raw.episode ?? null,
        episode_number: raw.episode_number ?? null,
        track: raw.track ?? null,
        track_number: raw.track_number ?? null,
        artists: raw.artists ?? null,
        album: raw.album ?? null,
        album_type: raw.album_type ?? null,
        album_artists: raw.album_artists ?? null,
        disc_number: raw.disc_number ?? null,
        platform: raw.extractor_key ?? raw.extractor ?? null,
        webpage_url: raw.webpage_url ?? null,
    }

    if (fmts && baseStreamUrl && url && streamType) {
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

export function extractMediaResponse(raw) {
    const directUrl = raw.url ?? null
    const splitUrls = !directUrl && raw.requested_formats?.length
        ? raw.requested_formats.map((f) => ({
            url: f.url,
            ext: f.ext,
            resolution: f.resolution ?? null,
            vcodec: f.vcodec && f.vcodec !== 'none' ? f.vcodec : null,
            acodec: f.acodec && f.acodec !== 'none' ? f.acodec : null,
            filesize: f.filesize || f.filesize_approx || null,
        }))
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

export function extractInfoResponse(raw) {
    return { success: true, ...shapeInfo(raw) }
}