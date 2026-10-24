# nexus-yt-dlp-api (v2.0.0)

Production-ready hybrid media extraction and streaming API built on **Node.js (Express)**, **yt-dlp**, and **ffmpeg**, with automatic YouTube PoToken support via **bgutil**. Designed for high concurrency, zero-disk streaming, and instant deployment on **Railway** or any Docker environment.

---

## Features

- ⚡ **True Streaming**: Direct CDN proxying or live streaming via `ffmpeg` with fragmented MP4 (`frag_keyframe`) — zero disk writes and zero memory buffering.
- 🎯 **Split Stream Muxing**: Automatically handles DASH/split-audio-video platforms (e.g. YouTube 1080p+) by piping video and audio streams into ffmpeg on the fly.
- 🛡️ **YouTube PoToken Integration**: Built-in Rust `bgutil-pot` token provider daemon running alongside the server to prevent YouTube 403 / bot detection errors.
- 🚦 **Concurrency & Rate Limiting**: Global async semaphore to throttle subprocess execution (`MAX_CONCURRENT`) and per-IP sliding window rate limiting across endpoints.
- ⚡ **In-Memory LRU Caching**: Stampede-protected caching with `lru-cache` for metadata and extractor queries.
- 🔒 **SSRF Protection**: Validates and restricts schemes and blocks private/loopback IP address ranges.
- 📦 **Batch Operations**: Resolve up to 10 media URLs concurrently with bounded chunking.
- 📊 **CORS & Thumbnail Proxy**: Dedicated thumbnail proxy endpoint with upstream streaming and caching headers.

---

## Requirements

- **Node.js** 20+
- **yt-dlp** (binary accessible via `PATH` or configured with `YTDLP_BIN`)
- **ffmpeg** (binary accessible via `PATH` or configured with `FFMPEG_BIN`)
- **bgutil-pot** / **bgutil-ytdlp-pot-provider** *(optional for general platforms, recommended for YouTube)*

---

## Quick Start

### 1. Local Development

```sh
# Clone repository and install dependencies
npm install

# Run in development mode (hot reloading with Node --watch)
npm run dev

# Run in production mode
npm start
```

The API starts on `http://localhost:8080` by default.

### 2. Docker Setup

The included multi-tool [`Dockerfile`](./Dockerfile) installs Node 20, Python3, FFmpeg, the latest `yt-dlp` binary, and the high-performance Rust `bgutil-pot` binary.

```sh
# Build Docker image
docker build -t nexus-yt-dlp-api .

# Run Docker container
docker run -p 8080:8080 nexus-yt-dlp-api
```

The container uses [`start.sh`](./start.sh) to initialize the background `bgutil-pot` server daemon on `127.0.0.1:4416`, waits for port readiness, and then boots the Express API.

### 3. Railway Deployment

This project is pre-configured with [`railway.toml`](./railway.toml):

```sh
railway init
railway up
```

Railway automatically injects the `PORT` environment variable and performs health checks on `/health` (or `/`).

---

## Environment Variables

All variables are optional with production-ready defaults:

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | HTTP port for the Express server |
| `YTDLP_BIN` | `yt-dlp` | Executable path for `yt-dlp` |
| `FFMPEG_BIN` | `ffmpeg` | Executable path for `ffmpeg` |
| `POT_BASE_URL` | `http://127.0.0.1:4416` | bgutil PoToken server endpoint |
| `MAX_CONCURRENT` | `8` | Global max simultaneous subprocess executions |
| `MAX_BATCH` | `10` | Max URLs allowed per `/batch` request |
| `BATCH_CONCURRENCY` | `3` | Max concurrent worker jobs inside a single batch |
| `TIMEOUT_RESOLVE` | `45000` | yt-dlp metadata extraction timeout (ms) |
| `TIMEOUT_FFMPEG` | `300000` | yt-dlp / ffmpeg streaming stream timeout (ms) |
| `TIMEOUT_HTTP` | `20000` | Upstream thumbnail/HTTP fetch timeout (ms) |
| `RATE_LIMIT_RESOLVE` | `30` | `/resolve` requests per IP per minute |
| `RATE_LIMIT_STREAM` | `20` | `/stream` & `/audio` requests per IP per minute |
| `RATE_LIMIT_BATCH` | `5` | `/batch` requests per IP per minute |
| `RATE_LIMIT_INFO` | `30` | `/info`, `/formats`, `/thumbnail` requests per IP per minute |
| `CACHE_TTL_RESOLVE` | `120000` | Resolved metadata cache TTL (2 minutes) |
| `MAX_DOWNLOAD_BYTES` | `2147483648` | Target size warning threshold (2 GB) |

---

## API Reference

### Response Standard

- **JSON Success Response**:
  ```json
  {
    "success": true,
    "data": { ... }
  }
  ```
- **JSON Error Response**:
  ```json
  {
    "success": false,
    "error": {
      "code": "ERROR_CODE",
      "message": "Human-readable description"
    }
  }
  ```
- **Stream / Binary Endpoints** (`/stream`, `/audio`, `/thumbnail`): Stream binary media chunks directly with proper `Content-Type` and `Content-Disposition`.

---

### Endpoints Overview

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | HTML Dashboard & Interactive Documentation |
| `GET` | `/health` | Service uptime and active concurrency metric |
| `GET` / `POST` | `/resolve` | Extract metadata and construct streamable URLs |
| `GET` | `/stream` | Real-time audio/video binary streaming |
| `GET` | `/audio` | Audio-only streaming alias (`.m4a`) |
| `GET` | `/info` | Comprehensive media details and metadata |
| `GET` | `/formats` | List available formats, resolutions, and codecs |
| `GET` | `/thumbnail` | Proxy thumbnail image without CORS issues |
| `POST` | `/batch` | Concurrent bulk URL resolution |
| `GET` | `/extractors` | List all supported platforms |

---

### Detailed Endpoint Documentation

#### 1. `GET /health`
Returns the operational health and real-time concurrency load of the service.

**Response:**
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "uptime": 240,
    "concurrent": 1
  }
}
```

---

#### 2. `GET /resolve` & `POST /resolve`
Resolves media metadata and produces ready-to-use streaming endpoints.

- **Parameters / JSON Body**:
  - `url` *(string, required)*: The media URL.
  - `type` *(string, optional)*: `video` (default) or `audio`.
  - `quality` *(string, optional)*: `best` (default), `worst`, height (e.g. `1080`, `720`, `480`), or bitrate (e.g. `128`, `96`).

> **Note**: If `type` and `quality` are omitted, `/resolve` returns a list of all available streamable formats.

**Example Request:**
```http
GET /resolve?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ&type=video&quality=1080
```

**Response:**
```json
{
  "success": true,
  "url": "http://localhost:8080/stream?url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3D...&type=video&quality=1080",
  "urls": null,
  "is_split": false,
  "title": "Rick Astley - Never Gonna Give You Up (Official Music Video)",
  "thumbnail": "https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg",
  "duration": 213,
  "duration_string": "3:33",
  "ext": "mp4",
  "resolution": "1920x1080",
  "filesize": 53456789,
  "uploader": "Rick Astley",
  "platform": "Youtube",
  "webpage_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
}
```

---

#### 3. `GET /stream`
Streams media directly to the client as an attachment or playable media stream.

**Parameters (Query String):**
- `url` *(string, required)*
- `type` *(string, optional)*: `video` (default) or `audio`
- `quality` *(string, optional)*: `best`, `worst`, height, or format ID

**Example:**
```http
GET /stream?url=https://www.tiktok.com/@user/video/123456789&type=video
```

**Headers Returned:**
```http
Content-Type: video/mp4
Content-Disposition: attachment; filename="media.mp4"
```

---

#### 4. `GET /audio`
Convenience alias for `/stream?type=audio`. Always delivers the best audio track (`.m4a`).

**Parameters (Query String):**
- `url` *(string, required)*
- `quality` *(string, optional)*: Target bitrate (e.g., `128`, `96`, `64`) or `best` / `worst`

**Example:**
```http
GET /audio?url=https://soundcloud.com/artist/track&quality=128
```

---

#### 5. `GET /info`
Fetches full video/audio metadata, channel details, chapter marks, and caption track info without returning direct stream URLs.

**Example Request:**
```http
GET /info?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ
```

**Response:**
```json
{
  "success": true,
  "id": "dQw4w9WgXcQ",
  "title": "Never Gonna Give You Up",
  "description": "...",
  "thumbnail": "https://...",
  "thumbnails": [{ "url": "https://...", "width": 1280, "height": 720 }],
  "duration": 213,
  "duration_string": "3:33",
  "upload_date": "20091025",
  "timestamp": 1256437200,
  "uploader": "Rick Astley",
  "channel": "Rick Astley",
  "channel_id": "UCuAXFkgsw1L7xaCfnd5JJOw",
  "platform": "Youtube",
  "webpage_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  "view_count": 1600000000,
  "like_count": 18000000,
  "comment_count": 3000000,
  "categories": ["Music"],
  "subtitles": ["en", "es"],
  "automatic_captions": ["en", "fr"]
}
```

---

#### 6. `GET /formats`
Lists all available video and audio streams, codecs, resolutions, bitrates, and raw format IDs.

**Example Request:**
```http
GET /formats?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ
```

**Response:**
```json
{
  "success": true,
  "title": "Never Gonna Give You Up",
  "platform": "Youtube",
  "webpage_url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  "formats": [
    {
      "format_id": "137",
      "ext": "mp4",
      "resolution": "1920x1080",
      "fps": 30,
      "vcodec": "avc1.640028",
      "acodec": null,
      "tbr": 2450.5,
      "filesize": 45000000,
      "has_video": true,
      "has_audio": false
    }
  ]
}
```

---

#### 7. `GET /thumbnail`
Proxies and streams the media's thumbnail image, bypassing CORS restrictions on web frontends.

**Example Request:**
```http
GET /thumbnail?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ
```
- Sets `Cache-Control: public, max-age=3600`.
- Proxies content directly via `undici`.

---

#### 8. `POST /batch`
Resolves up to `10` URLs concurrently in controlled batches. Failures in one URL do not crash the batch.

**Request Body:**
```json
{
  "urls": [
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://tiktok.com/@user/video/123"
  ],
  "type": "video",
  "quality": "720"
}
```

**Response:**
```json
{
  "success": true,
  "total": 2,
  "succeeded": 2,
  "failed": 0,
  "results": [
    {
      "url_input": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "success": true,
      "url": "http://localhost:8080/stream?url=https%3A%2F%2Fwww.youtube.com...&type=video&quality=720",
      "title": "Never Gonna Give You Up",
      "platform": "Youtube"
    }
  ]
}
```

---

#### 9. `GET /extractors`
Returns a list of all extractors supported by the active `yt-dlp` installation.

**Parameters (Query String):**
- `search` *(string, optional)*: Case-insensitive search filter (e.g. `?search=tiktok`).

**Response:**
```json
{
  "success": true,
  "total": 1,
  "extractors": ["TikTok"]
}
```

---

## Error Handling

Standardized JSON error responses with meaningful HTTP status codes and error constants:

| Error Code | HTTP Status | Description |
|---|---|---|
| `INVALID_URL` | `400` | Missing, malformed, or invalid URL format |
| `INVALID_TYPE` | `400` | Type must be `video` or `audio` |
| `INVALID_QUALITY` | `400` | Unrecognized quality parameter |
| `BAD_REQUEST` | `400` | Missing body or query parameters |
| `SSRF_BLOCKED` | `400` | Access to private, local, or loopback IP range denied |
| `AUTH_REQUIRED` | `403` | Content requires login or authentication credentials |
| `PRIVATE_CONTENT` | `403` | Video is private or members-only |
| `MEDIA_NOT_FOUND` | `404` | Media content was removed or not found |
| `NOT_FOUND` | `404` | API route does not exist |
| `UNSUPPORTED_URL` | `422` | No yt-dlp extractor matches the provided URL |
| `RATE_LIMITED` | `429` | Request limit exceeded for this IP |
| `STREAM_FAILED` | `500` | Subprocess streaming or pipe error |
| `EXTRACTION_FAILED` | `500` | yt-dlp encountered an unexpected extraction error |
| `UPSTREAM_FAILED` | `502` | Platform CDN returned 403 or network failure |
| `SERVER_BUSY` | `503` | Server is at maximum concurrent processing capacity |
| `PROCESS_TIMEOUT` | `504` | Subprocess timed out |

---

## Architecture & Design

```
                     ┌──────────────────┐
                     │   Incoming Req   │
                     └─────────┬────────┘
                               │
                [Rate Limiter & Concurrency]
                               │
               ┌───────────────┴───────────────┐
               ▼                               ▼
       [/resolve, /info]               [/stream, /audio]
               │                               │
        [LRU Metadata]               [yt-dlp spawnStream]
               │                               │
       [yt-dlp extract]               [Real-Time stdout]
               │                               │
        [JSON Response]               [Direct Pipe to HTTP]
```

- **Zero Memory Leaks**: Subprocess stdout streams pipe directly into Express responses with immediate cancellation handling on client disconnect (`req.once('close')`).
- **LRU In-Flight Deduplication**: Simultaneous requests for identical media are coalesced into a single yt-dlp fetch invocation.
- **Graceful Shutdown**: Traps `SIGTERM` and `SIGINT` signals, halts new incoming requests, and allows 10 seconds for active streaming operations to complete.

---

## License

MIT