import { spawn } from 'child_process';
import { TIMEOUT_PROCESS_KILL } from '../constants/index.js';

// Kill a process (SIGTERM then SIGKILL after grace period)
export function killProcess(proc) {
  if (!proc || proc.killed || proc.exitCode !== null) return;
  try {
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (!proc.killed && proc.exitCode === null) {
        try { proc.kill('SIGKILL'); } catch {}
      }
    }, TIMEOUT_PROCESS_KILL).unref();
  } catch {}
}

// Spawn and collect stdout as a string with timeout
// Returns { stdout, stderr }
export function spawnCollect(bin, args, { timeout, signal } = {}) {
  return new Promise((resolve, reject) => {
    let stdout = '', stderr = '', settled = false;
    const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let timer;

    const settle = (fn) => { if (settled) return; settled = true; if (timer) clearTimeout(timer); fn(); };

    if (timeout) {
      timer = setTimeout(() => {
        killProcess(proc);
        settle(() => reject(new Error(`Process timed out after ${timeout}ms`)));
      }, timeout);
    }

    if (signal) {
      signal.addEventListener('abort', () => {
        killProcess(proc);
        settle(() => reject(new Error('Process aborted')));
      }, { once: true });
    }

    proc.stdout.on('data', (d) => { stdout += d; });
    proc.stderr.on('data', (d) => { stderr += d; });
    proc.on('error', (err) => settle(() => reject(err)));
    proc.on('close', (code) => {
      settle(() => {
        if (code !== 0) return reject(new Error(stderr.trim() || `Process exited with code ${code}`));
        resolve({ stdout, stderr });
      });
    });
  });
}

// Spawn a process and return the proc handle with stderr collection
// stdout is available as proc.stdout stream
export function spawnStream(bin, args, { signal } = {}) {
  const proc = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderrBuf = '';
  proc.stderr.on('data', (d) => { stderrBuf += d; });
  proc.getStderr = () => stderrBuf;

  if (signal) {
    signal.addEventListener('abort', () => killProcess(proc), { once: true });
  }
  return proc;
}
