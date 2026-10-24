import { spawnCollect } from '../services/process.js';
import { YTDLP_BIN, MAX_BATCH } from '../constants/index.js';

let _version = null;

export async function getYtDlpVersion() {
  if (_version) return _version;
  const { stdout } = await spawnCollect(YTDLP_BIN, ['--version'], { timeout: 10_000 });
  _version = stdout.trim();
  return _version;
}

export function buildHomePage(version, extractorCount) {
  const count = extractorCount.toLocaleString();
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>nexus-yt-dlp-api</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
:root{--bg:#0a0a0f;--surface:#13131a;--surface2:#1c1c26;--border:#ffffff12;--border2:#ffffff20;--text:#f0f0f5;--muted:#8888a0;--accent:#5b8cff;--accent2:#3ef07c;--mono:'JetBrains Mono',monospace}
body{background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;font-size:15px;line-height:1.6}
a{color:var(--accent);text-decoration:none}
code{font-family:var(--mono);font-size:13px;background:var(--surface2);border:1px solid var(--border2);padding:2px 7px;border-radius:5px;color:var(--accent2)}
pre{font-family:var(--mono);font-size:13px;background:var(--surface);border:1px solid var(--border2);border-radius:10px;padding:18px 20px;overflow-x:auto;line-height:1.7}
.nav{display:flex;align-items:center;justify-content:space-between;padding:16px 40px;border-bottom:1px solid var(--border);background:var(--bg)}
.nav-logo{font-size:15px;font-weight:600}.nav-logo span{color:var(--accent)}
.badge{font-size:12px;background:var(--surface2);border:1px solid var(--border2);padding:3px 10px;border-radius:20px;color:var(--muted);font-family:var(--mono)}
.hero{padding:80px 40px 60px;max-width:860px;margin:0 auto;text-align:center}
.hero h1{font-size:48px;font-weight:700;letter-spacing:-1.5px;line-height:1.1;margin-bottom:16px}
.hero h1 span{color:var(--accent)}
.hero-sub{font-size:17px;color:var(--muted);max-width:560px;margin:0 auto 40px}
.stats{display:flex;gap:40px;justify-content:center}
.stat-num{font-size:32px;font-weight:700}.stat-num span{color:var(--accent)}
.stat-label{font-size:13px;color:var(--muted);margin-top:2px}
.section{max-width:900px;margin:0 auto;padding:60px 40px}
.section h2{font-size:28px;font-weight:700;margin-bottom:24px}
.ep{border:1px solid var(--border);border-radius:10px;margin-bottom:8px;overflow:hidden}
.ep-head{display:flex;align-items:center;gap:12px;padding:14px 18px;background:var(--surface)}
.method{font-family:var(--mono);font-size:11px;font-weight:700;padding:3px 8px;border-radius:5px;min-width:50px;text-align:center}
.get{background:#1a3a2a;color:#3ef07c;border:1px solid #3ef07c30}
.post{background:#1a2a3a;color:#5b8cff;border:1px solid #5b8cff30}
.path{font-family:var(--mono);font-size:14px}
.desc{font-size:13px;color:var(--muted);margin-left:auto}
.ep-body{padding:20px;border-top:1px solid var(--border)}
table{width:100%;border-collapse:collapse;margin:12px 0}
th{text-align:left;font-size:12px;color:var(--muted);padding-bottom:8px;border-bottom:1px solid var(--border)}
td{padding:8px 0;border-bottom:1px solid var(--border);font-size:14px;vertical-align:top}
td:first-child{font-family:var(--mono);font-size:13px;color:var(--accent2);width:120px}
.req{font-size:10px;background:#2a1a1a;color:#ff6b6b;border:1px solid #ff6b6b30;padding:2px 5px;border-radius:4px;margin-left:5px}
.opt{font-size:10px;background:var(--surface2);color:var(--muted);border:1px solid var(--border2);padding:2px 5px;border-radius:4px;margin-left:5px}
.footer{border-top:1px solid var(--border);padding:40px;text-align:center;color:var(--muted);font-size:13px}
hr{border:none;border-top:1px solid var(--border)}
</style>
</head>
<body>
<nav class="nav">
  <div class="nav-logo">nexus<span>-yt-dlp-api</span> <span class="badge">v2</span></div>
  <span class="badge">yt-dlp ${version}</span>
</nav>
<div class="hero">
  <h1>Hybrid Media API.<br><span>Built for production.</span></h1>
  <p class="hero-sub">Resolve, stream, and download media from ${count}+ platforms. True streaming with ffmpeg muxing for split streams.</p>
  <div class="stats">
    <div><div class="stat-num"><span>${count}</span></div><div class="stat-label">Supported sites</div></div>
    <div><div class="stat-num">9</div><div class="stat-label">Endpoints</div></div>
    <div><div class="stat-num"><span>0</span></div><div class="stat-label">Auth required</div></div>
  </div>
</div>
<hr>
<section class="section">
  <h2>Endpoints</h2>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/</span><span class="desc">Home + health</span></div></div>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/resolve</span><span class="desc">Resolve metadata and stream URLs</span></div>
    <div class="ep-body"><table><thead><tr><th>Param</th><th>Description</th></tr></thead><tbody>
      <tr><td>url<span class="req">required</span></td><td>Media URL</td></tr>
      <tr><td>type<span class="opt">optional</span></td><td><code>video</code> (default) or <code>audio</code></td></tr>
      <tr><td>quality<span class="opt">optional</span></td><td><code>best</code> (default), <code>worst</code>, height (720), or bitrate (128)</td></tr>
    </tbody></table>
    <pre>GET /resolve?url=https://youtube.com/watch?v=...&type=video&quality=720
POST /resolve  { "url": "...", "type": "audio", "quality": "128" }</pre>
    </div>
  </div>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/stream</span><span class="desc">Stream media — direct proxy or ffmpeg mux</span></div>
    <div class="ep-body"><table><thead><tr><th>Param</th><th>Description</th></tr></thead><tbody>
      <tr><td>url<span class="req">required</span></td><td>Media URL</td></tr>
      <tr><td>type<span class="opt">optional</span></td><td><code>video</code> or <code>audio</code></td></tr>
      <tr><td>quality<span class="opt">optional</span></td><td>Height or bitrate</td></tr>
    </tbody></table>
    <pre>GET /stream?url=https://tiktok.com/...&type=video
GET /stream?url=https://youtube.com/...&type=audio&quality=128</pre>
    </div>
  </div>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/audio</span><span class="desc">Audio-only alias for /stream?type=audio</span></div>
    <div class="ep-body"><pre>GET /audio?url=https://youtube.com/watch?v=...&quality=128</pre></div>
  </div>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/info</span><span class="desc">Full metadata without stream URLs</span></div>
    <div class="ep-body"><pre>GET /info?url=https://youtube.com/watch?v=...</pre></div>
  </div>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/formats</span><span class="desc">All available formats and qualities</span></div>
    <div class="ep-body"><pre>GET /formats?url=https://youtube.com/watch?v=...</pre></div>
  </div>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/thumbnail</span><span class="desc">Proxy thumbnail image (avoids CORS)</span></div>
    <div class="ep-body"><pre>GET /thumbnail?url=https://youtube.com/watch?v=...</pre></div>
  </div>
  <div class="ep"><div class="ep-head"><span class="method post">POST</span><span class="path">/batch</span><span class="desc">Resolve up to ${MAX_BATCH} URLs concurrently</span></div>
    <div class="ep-body"><pre>POST /batch
{ "urls": ["https://..."], "type": "video", "quality": "720" }</pre>
    </div>
  </div>
  <div class="ep"><div class="ep-head"><span class="method get">GET</span><span class="path">/extractors</span><span class="desc">List all ${count} supported platforms</span></div>
    <div class="ep-body"><pre>GET /extractors
GET /extractors?search=tiktok</pre></div>
  </div>
</section>
<hr>
<section class="section">
  <h2>Error format</h2>
  <pre>{ "success": false, "error": { "code": "ERROR_CODE", "message": "Human-readable message" } }</pre>
  <p style="margin-top:16px;color:var(--muted)">Codes: INVALID_URL · INVALID_TYPE · INVALID_QUALITY · MEDIA_NOT_FOUND · EXTRACTION_FAILED · UPSTREAM_FAILED · STREAM_FAILED · PROCESS_TIMEOUT · RATE_LIMITED · SERVER_BUSY · AUTH_REQUIRED · PRIVATE_CONTENT · UNSUPPORTED_URL · SSRF_BLOCKED</p>
</section>
<div class="footer">nexus-yt-dlp-api v2 &nbsp;·&nbsp; yt-dlp ${version} &nbsp;·&nbsp; ${count} supported sites</div>
</body>
</html>`;
}
