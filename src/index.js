import express from 'express';
import { PORT } from './constants/index.js';
import { requestId, requestLogger } from './middleware/requestId.js';
import { getYtDlpVersion, buildHomePage } from './routes/home.js';
import { listExtractors } from './services/resolver.js';
import { globalSemaphore } from './services/concurrency.js';
import { sendError, ApiError, CODES } from './utils/errors.js';

import resolveRouter from './routes/resolve.js';
import streamRouter from './routes/stream.js';
import audioRouter from './routes/audio.js';
import infoRouter from './routes/info.js';
import formatsRouter from './routes/formats.js';
import thumbnailRouter from './routes/thumbnail.js';
import batchRouter from './routes/batch.js';
import extractorsRouter from './routes/extractors.js';

const app = express();

app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));
app.use(requestId);
app.use(requestLogger);

app.get('/', async (req, res) => {
  try {
    const [version, extractors] = await Promise.all([getYtDlpVersion(), listExtractors()]);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(buildHomePage(version, extractors.length));
  } catch (err) {
    res.status(500).json({ success: false, error: { code: CODES.EXTRACTION_FAILED, message: err.message } });
  }
});

app.get('/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', uptime: Math.floor(process.uptime()), concurrent: globalSemaphore.active } });
});

app.use('/resolve', resolveRouter);
app.use('/stream', streamRouter);
app.use('/audio', audioRouter);
app.use('/info', infoRouter);
app.use('/formats', formatsRouter);
app.use('/thumbnail', thumbnailRouter);
app.use('/batch', batchRouter);
app.use('/extractors', extractorsRouter);

app.use((req, res) => {
  sendError(res, new ApiError(CODES.NOT_FOUND, `No route: ${req.method} ${req.path}`, 404));
});

app.use((err, req, res, next) => {
  console.error(JSON.stringify({ level: 'ERROR', id: req.id, err: err.message }));
  sendError(res, err);
});

// ── Graceful shutdown ──────────────────────────────────────────────────────
let server;
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ level: 'INFO', msg: `${signal} received — shutting down` }));
  server.close(() => {
    console.log(JSON.stringify({ level: 'INFO', msg: 'HTTP server closed' }));
    process.exit(0);
  });
  setTimeout(() => {
    console.log(JSON.stringify({ level: 'WARN', msg: 'Forcing exit after grace period' }));
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

server = app.listen(PORT, '0.0.0.0', () => {
  console.log(JSON.stringify({ level: 'INFO', msg: `nexus-yt-dlp-api v2 listening on port ${PORT}` }));
});
