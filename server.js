const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { APP_PASSWORD, PORT = 3000 } = process.env;
// Tolerate common paste mistakes: spaces, quotes, or the whole RPC URL instead of just the key.
let HELIUS_API_KEY = (process.env.HELIUS_API_KEY || '').trim().replace(/^["']|["']$/g, '');
HELIUS_API_KEY = (HELIUS_API_KEY.match(/api-key=([^&\s]+)/) || [, HELIUS_API_KEY])[1];
if (!HELIUS_API_KEY || !APP_PASSWORD) {
  console.error('Set the HELIUS_API_KEY and APP_PASSWORD environment variables.');
  process.exit(1);
}

// Only the read-only calls the page needs, so the key can't be used for anything else.
const METHODS = new Set(['getTransactionsForAddress', 'getSignaturesForAddress', 'getTransaction', 'getAssetBatch']);
const page = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
const hash = s => crypto.createHash('sha256').update(s).digest();

// Any username; the password must match APP_PASSWORD.
function authorized(req) {
  const [scheme, value = ''] = (req.headers.authorization || '').split(' ');
  const decoded = Buffer.from(value, 'base64').toString();
  const password = decoded.slice(decoded.indexOf(':') + 1);
  return scheme === 'Basic' && crypto.timingSafeEqual(hash(password), hash(APP_PASSWORD));
}

function send(res, status, body, type = 'application/json', headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}
const fail = (res, status, message) => send(res, status, JSON.stringify({ error: { message } }));

async function proxy(req, res) {
  if (!(req.headers['content-type'] || '').startsWith('application/json')) return fail(res, 415, 'JSON only');
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 20000) return fail(res, 413, 'Request too large');
  }
  let method, params;
  try { ({ method, params } = JSON.parse(raw)); } catch { return fail(res, 400, 'Bad JSON'); }
  if (!METHODS.has(method)) return fail(res, 400, 'Method not allowed');
  try {
    const upstream = await fetch('https://mainnet.helius-rpc.com/?api-key=' + encodeURIComponent(HELIUS_API_KEY), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(30000)
    });
    if (upstream.status === 401) {
      console.error('Helius rejected HELIUS_API_KEY (length ' + HELIUS_API_KEY.length + ')');
      return fail(res, 400, 'Helius rejected the server\'s API key. Check HELIUS_API_KEY in Railway and redeploy');
    }
    send(res, upstream.status, await upstream.text());
  } catch {
    fail(res, 502, 'Could not reach Helius');
  }
}

http.createServer((req, res) => {
  if (req.url === '/health') return send(res, 200, 'ok', 'text/plain');
  if (!authorized(req)) return send(res, 401, 'Password required', 'text/plain', { 'WWW-Authenticate': 'Basic realm="walletcheck"' });
  if (req.method === 'GET' && req.url === '/') return send(res, 200, page, 'text/html; charset=utf-8');
  if (req.method === 'POST' && req.url === '/api/rpc') return proxy(req, res).catch(() => res.destroy());
  send(res, 404, 'Not found', 'text/plain');
}).listen(PORT, () => console.log('walletcheck listening on ' + PORT));
