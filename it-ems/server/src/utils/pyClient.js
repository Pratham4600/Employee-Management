const logger = require('./logger');

const PRIMARY_PY_URL = process.env.PYSERVICE_URL || 'http://127.0.0.1:8000';
let resolvedPyUrl = null;

async function resolvePyUrl() {
  if (resolvedPyUrl) return resolvedPyUrl;
  const candidates = [PRIMARY_PY_URL, 'http://127.0.0.1:8001'];
  for (const base of candidates) {
    try {
      const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        const j = await r.json();
        if (j?.service === 'it-ems-pyservice') {
          resolvedPyUrl = base;
          return base;
        }
      }
    } catch {
      // try next candidate
    }
  }
  return PRIMARY_PY_URL;
}

function getPyUrl() {
  return resolvedPyUrl || PRIMARY_PY_URL;
}

async function callPyJson(path, { method = 'POST', body = undefined } = {}) {
  const base = await resolvePyUrl();
  const url = `${base}${path}`;
  try {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Python service error (${res.status}): ${txt}`);
    }
    return await res.json();
  } catch (err) {
    resolvedPyUrl = null;
    logger.warn(`Python service call failed (${url}): ${err.message}`);
    const error = new Error('Python PDF/Analytics microservice is currently unavailable. Please ensure pyservice (port 8000) is running.');
    error.statusCode = 503;
    throw error;
  }
}

async function callPyBinary(path, body) {
  const base = await resolvePyUrl();
  const url = `${base}${path}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Python service binary error (${res.status}): ${txt}`);
    }
    const arrayBuf = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      contentType: res.headers.get('content-type') || 'application/octet-stream',
      disposition: res.headers.get('content-disposition') || '',
    };
  } catch (err) {
    resolvedPyUrl = null;
    logger.warn(`Python service binary call failed (${url}): ${err.message}`);
    const error = new Error('Python document service (port 8000) is unavailable right now.');
    error.statusCode = 503;
    throw error;
  }
}

module.exports = { callPyJson, callPyBinary, getPyUrl, resolvePyUrl };
