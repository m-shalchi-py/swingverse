// The upstream Swingverse Worker serves scene blocks only to same-origin POSTs,
// encrypted with a fresh ECDH key per request. Keep that protocol on Node.
const fs = require('node:fs/promises');
const path = require('node:path');
const {webcrypto} = require('node:crypto');
const {subtle} = webcrypto;
const prefix = '/games/swingverse/scene/';
const curve = {name:'ECDH',namedCurve:'P-256'};

module.exports = function scene(req, res) {
  let url;
  try { url = new URL(req.url, 'http://local'); } catch { return false; }
  if (!url.pathname.startsWith(prefix)) return false;
  const reject = status => { if (!res.headersSent) res.writeHead(status); res.end(); };
  const name = url.pathname.slice(prefix.length);
  let origin;
  try { origin = new URL(req.headers.origin); } catch { reject(404); return true; }
  const forwarded = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwarded || (req.socket.encrypted ? 'https' : 'http');
  if (!/^[0-9a-f]{16}-\d+$/.test(name) || req.method !== 'POST' ||
      origin.host !== req.headers.host || origin.protocol !== protocol + ':' ||
      Number(req.headers['content-length']) !== 65) { reject(404); return true; }
  const parts = []; let length = 0, bad = false;
  req.on('data', chunk => { length += chunk.length; if (length > 65) bad = true; else parts.push(chunk); });
  req.on('end', async () => {
    if (bad || length !== 65) return reject(400);
    try {
      const bytes = await fs.readFile(path.join(__dirname, 'public/games/swingverse/scene', name));
      const peer = await subtle.importKey('raw', Buffer.concat(parts), curve, false, []);
      const pair = await subtle.generateKey(curve, false, ['deriveKey']);
      const key = await subtle.deriveKey({name:'ECDH',public:peer},pair.privateKey,{name:'AES-GCM',length:256},false,['encrypt']);
      const iv = webcrypto.getRandomValues(new Uint8Array(12));
      const body = await subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(url.pathname)},key,bytes);
      const publicKey = await subtle.exportKey('raw',pair.publicKey);
      const output = Buffer.concat([Buffer.from(publicKey),Buffer.from(iv),Buffer.from(body)]);
      res.writeHead(200, {'Content-Type':'application/octet-stream','Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','Content-Length':output.length});
      res.end(output);
    } catch { reject(404); }
  });
  req.on('error', () => reject(400));
  return true;
};
