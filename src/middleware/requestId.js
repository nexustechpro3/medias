import { randomBytes } from 'crypto';

export function requestId(req, res, next) {
  req.id = randomBytes(6).toString('hex');
  req.startTime = Date.now();
  res.setHeader('X-Request-Id', req.id);
  next();
}

export function requestLogger(req, res, next) {
  res.on('finish', () => {
    const ms = Date.now() - req.startTime;
    const level = res.statusCode >= 500 ? 'ERROR' : res.statusCode >= 400 ? 'WARN' : 'INFO';
    console.log(JSON.stringify({
      level,
      id: req.id,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms,
    }));
  });
  next();
}
