import { createPublicDataCache } from '../server/public-data.mjs';
import { createModelFetch } from '../server/model-fetch.mjs';
import {
  CHAT_COLLECTIONS, CHAT_LIMITS, ModelError, buildChatPrompt, createRateLimiter, createScriptFilter, expandQuestion,
  normalizeChatRequest, readModelConfig, streamAnswer
} from '../server/lab-chat.mjs';

// POST /api/chat streams newline-delimited JSON events to the site assistant:
// {type:"sources"} → {type:"delta"}… → {type:"done"}, or {type:"fallback"} when
// the lab model is off, and {type:"error"} when the request itself is refused.
const sharedData = createPublicDataCache();
// Shared, so a warm function remembers which Spark entry address works.
const modelFetch = createModelFetch();

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function header(req, name) {
  const value = req.headers?.[name];
  return Array.isArray(value) ? value[0] : value || '';
}

function clientKey(req) {
  // Vercel sets x-forwarded-for itself; clients cannot choose this value there.
  return header(req, 'x-forwarded-for').split(',')[0].trim() || header(req, 'x-real-ip') || req.socket?.remoteAddress || 'unknown';
}

function sameOrigin(req) {
  const origin = header(req, 'origin');
  if (!origin) return true;
  try { return new URL(origin).host === (header(req, 'x-forwarded-host') || header(req, 'host')); } catch { return false; }
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null && req.body !== '') {
    if (Buffer.isBuffer(req.body) || typeof req.body === 'string') {
      const text = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : req.body;
      if (Buffer.byteLength(text) > CHAT_LIMITS.bodyBytes) throw new RequestError(413, 'too_large');
      return JSON.parse(text);
    }
    if (Buffer.byteLength(JSON.stringify(req.body)) > CHAT_LIMITS.bodyBytes) throw new RequestError(413, 'too_large');
    return req.body;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > CHAT_LIMITS.bodyBytes) throw new RequestError(413, 'too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
}

function open(res, status = 200) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
}

function emit(res, event) {
  if (res.destroyed || res.writableEnded) return false;
  res.write(`${JSON.stringify(event)}\n`);
  return true;
}

function refuse(res, status, code) {
  open(res, status);
  emit(res, { type: 'error', code });
  res.end();
}

export function createChatHandler({
  readCollection = name => sharedData.read(name),
  fetchImpl = modelFetch,
  env = process.env,
  allow = createRateLimiter(),
  log = console
} = {}) {
  return async (req, res) => {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return refuse(res, 405, 'method');
    }
    if (!sameOrigin(req)) return refuse(res, 403, 'origin');
    // A JSON content type makes other sites' browsers ask first, and we never agree.
    if (!/^application\/json\b/i.test(header(req, 'content-type'))) return refuse(res, 415, 'content_type');
    let request;
    try {
      request = normalizeChatRequest(await readBody(req));
    } catch (error) {
      return refuse(res, error instanceof RequestError ? error.status : 400, error instanceof RequestError ? error.code : 'invalid');
    }
    if (!request) return refuse(res, 400, 'invalid');
    if (!allow(clientKey(req))) {
      res.setHeader('Retry-After', '60');
      return refuse(res, 429, 'rate_limited');
    }

    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.on?.('close', cancel);
    try {
      const results = await Promise.allSettled(CHAT_COLLECTIONS.map(name => readCollection(name)));
      const collections = Object.fromEntries(CHAT_COLLECTIONS.flatMap((name, index) =>
        results[index].status === 'fulfilled' && Array.isArray(results[index].value?.items) ? [[name, results[index].value.items]] : []));
      if (!Object.keys(collections).length) return refuse(res, 503, 'data_unavailable');

      const config = readModelConfig(env);
      const previousQuestion = [...request.history].reverse().find(message => message.role === 'user')?.content || '';
      let expansion = { keywords: [], types: [] };
      let modelDown = !config;
      if (config) {
        try {
          expansion = await expandQuestion({ question: request.question, previousQuestion, config, fetchImpl, signal: controller.signal });
        } catch (error) {
          // A refused or unreachable model also fails the answer; skip the wait.
          if (error instanceof ModelError && error.reason !== 'timeout') modelDown = true;
          log.warn?.(`Lab chat keyword step failed: ${error?.message || error}`);
        }
      }
      const prompt = buildChatPrompt({ ...request, collections, expansion: expansion.keywords, kinds: expansion.types });
      open(res);
      emit(res, { type: 'sources', items: prompt.sources });
      if (modelDown) {
        emit(res, { type: 'fallback', reason: config ? 'offline' : 'not_configured' });
        return res.end();
      }
      let started = false;
      const filter = createScriptFilter();
      try {
        for await (const text of streamAnswer({ messages: prompt.messages, config, fetchImpl, signal: controller.signal })) {
          started = true;
          const clean = filter.push(text);
          if (clean && !emit(res, { type: 'delta', text: clean })) return;
        }
        const rest = filter.flush();
        if (rest) emit(res, { type: 'delta', text: rest });
        emit(res, { type: 'done' });
      } catch (error) {
        log.warn?.(`Lab chat answer failed: ${error?.message || error}`);
        if (controller.signal.aborted && res.destroyed) return;
        if (started) emit(res, { type: 'error', code: 'interrupted' });
        else emit(res, { type: 'fallback', reason: error instanceof ModelError && error.reason === 'busy' ? 'busy' : 'offline' });
      }
      res.end();
    } catch (error) {
      log.error?.(`Lab chat failed: ${error?.message || error}`);
      if (!res.headersSent) return refuse(res, 500, 'server');
      emit(res, { type: 'error', code: 'server' });
      res.end();
    } finally {
      res.off?.('close', cancel);
    }
  };
}

export default createChatHandler();
