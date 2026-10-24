import { MAX_CONCURRENT } from '../constants/index.js';
import { ApiError, CODES } from '../utils/errors.js';

class Semaphore {
  constructor(limit) {
    this._limit = limit;
    this._active = 0;
    this._queue = [];
  }

  get active() { return this._active; }
  get queued() { return this._queue.length; }

  acquire() {
    return new Promise((resolve) => {
      const tryAcquire = () => {
        if (this._active < this._limit) {
          this._active++;
          resolve(() => { this._active--; this._drain(); });
        } else {
          this._queue.push(tryAcquire);
        }
      };
      tryAcquire();
    });
  }

  _drain() {
    if (this._queue.length && this._active < this._limit) {
      this._queue.shift()();
    }
  }

  async run(fn) {
    const release = await this.acquire();
    try { return await fn(); } finally { release(); }
  }
}

export const globalSemaphore = new Semaphore(MAX_CONCURRENT);

// Immediately throws SERVER_BUSY if at capacity — used on non-queued endpoints.
export function acquireOrReject() {
  if (globalSemaphore.active >= MAX_CONCURRENT) {
    throw new ApiError(CODES.SERVER_BUSY, `Server is busy (${MAX_CONCURRENT} concurrent operations active). Try again shortly.`, 503);
  }
  return globalSemaphore.acquire();
}
