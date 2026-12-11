import https from 'node:https';
import net from 'node:net';
import { promises as dns } from 'node:dns';
import { Readable } from 'node:stream';

// The lab model is reached through Tailscale Funnel, whose name answers with
// two entry addresses. One of them can stall in the middle of the TLS
// handshake while the other works (seen on 2026-12-11), so a request tries the
// addresses in turn: an entry that has not finished the handshake in time is
// left for the next one, and the entry that last worked is tried first.
// A healthy entry finishes the handshake in about a second; 2.5 s also keeps a
// switch inside the 6 s keyword step.
export const HANDSHAKE_MS = 2500;

export function createModelFetch({
  resolve = host => dns.resolve4(host),
  connect = connectVia,
  fallback = fetch,
  handshakeMs = HANDSHAKE_MS
} = {}) {
  let preferred = '';
  return async function modelFetch(url, init = {}) {
    const target = new URL(url);
    let addresses = [];
    if (target.protocol === 'https:' && !net.isIP(target.hostname)) {
      try { addresses = [...new Set(await resolve(target.hostname))]; } catch { addresses = []; }
    }
    if (addresses.length < 2) return fallback(url, init);

    const queue = addresses.includes(preferred) ? [preferred, ...addresses.filter(address => address !== preferred)] : addresses;
    let retriedReuse = false;
    let lastError;
    while (queue.length) {
      const address = queue.shift();
      try {
        // The last entry gets no handshake limit: the caller's own time limit decides.
        const response = await connect(target, address, init, queue.length ? handshakeMs : 0);
        preferred = address;
        return response;
      } catch (error) {
        if (init.signal?.aborted) throw error;
        // A kept-alive connection the far end has closed fails at once; open a new one.
        if (error?.reusedSocket && !retriedReuse) {
          retriedReuse = true;
          queue.unshift(address);
          continue;
        }
        lastError = error;
      }
    }
    throw lastError;
  };
}

// One kept-alive connection pool per entry address, so a reused connection
// always belongs to the address it is reused for.
const agents = new Map();
function agentFor(address) {
  if (!agents.has(address)) agents.set(address, new https.Agent({ keepAlive: true }));
  return agents.get(address);
}

export function connectVia(target, address, init = {}, handshakeMs = 0) {
  return new Promise((resolve, reject) => {
    const family = net.isIP(address) || 4;
    let timer;
    const request = https.request({
      hostname: target.hostname,
      servername: target.hostname,
      port: target.port || 443,
      path: `${target.pathname}${target.search}`,
      method: init.method || 'GET',
      headers: init.headers,
      agent: agentFor(address),
      signal: init.signal,
      lookup: (hostname, options, callback) => (options?.all ? callback(null, [{ address, family }]) : callback(null, address, family))
    }, response => {
      clearTimeout(timer);
      const headers = new Headers();
      for (const [name, value] of Object.entries(response.headers)) {
        for (const item of [].concat(value)) headers.append(name, item);
      }
      const body = [204, 304].includes(response.statusCode) ? null : Readable.toWeb(response);
      resolve(new Response(body, { status: response.statusCode, headers }));
    });
    if (handshakeMs) {
      timer = setTimeout(() => {
        const error = new Error(`TLS handshake with ${address} took over ${handshakeMs} ms`);
        error.code = 'HANDSHAKE_TIMEOUT';
        request.destroy(error);
      }, handshakeMs);
      request.on('socket', socket => {
        if (request.reusedSocket) clearTimeout(timer);
        else socket.once('secureConnect', () => clearTimeout(timer));
      });
    }
    request.on('error', error => {
      clearTimeout(timer);
      if (request.reusedSocket) error.reusedSocket = true;
      reject(error);
    });
    request.end(init.body);
  });
}
