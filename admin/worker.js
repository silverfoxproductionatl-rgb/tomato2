// Tomato2 content API (Cloudflare Worker)
// Bindings needed in Cloudflare:
//   KV namespace  -> variable name: T2
//   Secret        -> ADMIN_PASSWORD  (the staff password, typed by the store)
// Everything else (signing key) is created automatically and kept in KV.

const SITE = 'https://tomato-2.com';
const ALLOWED_ORIGINS = [SITE, 'https://www.tomato-2.com', 'https://tomato-sushiyoko.github.io', 'http://localhost:8765'];
const MAX_IMG = 3 * 1024 * 1024; // 3 MB after browser-side resize
const SLOTS = ['hero','onigiri','bento','egg-sando','fruit-sando','osozai','sushi','sake','pantry','bread','party-40','party-60','party-75','party-185','party-200','chef','sale','storefront','sushiyoko'];
const EMPTY = { photos: {}, notice: { on: false, style: 'red', en: '', ja: '', link: '', start: '', end: '' }, events: [], sales: [], arrivals: [], updated: '' };

function cors(req) {
  const o = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(o) ? o : SITE,
    'Access-Control-Allow-Methods': 'GET,PUT,POST,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Vary': 'Origin'
  };
}
const json = (req, data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(req), ...extra } });

const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function signingKey(env) {
  let k = await env.T2.get('sys:key');
  if (!k) {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    k = b64u(raw);
    await env.T2.put('sys:key', k);
  }
  return crypto.subtle.importKey('raw', enc.encode(k + '|' + (env.ADMIN_PASSWORD || '')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function makeToken(env, hours = 12) {
  const exp = Date.now() + hours * 3600e3;
  const sig = await crypto.subtle.sign('HMAC', await signingKey(env), enc.encode(String(exp)));
  return exp + '.' + b64u(sig);
}
async function checkToken(env, req) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const [exp, sig] = t.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = b64u(await crypto.subtle.sign('HMAC', await signingKey(env), enc.encode(exp)));
  if (good.length !== sig.length) return false;
  let d = 0; for (let i = 0; i < good.length; i++) d |= good.charCodeAt(i) ^ sig.charCodeAt(i);
  return d === 0;
}
async function safeEqual(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const p = new Uint8Array(x), q = new Uint8Array(y); let d = 0;
  for (let i = 0; i < p.length; i++) d |= p[i] ^ q[i];
  return d === 0;
}

// ---- content cleaning: only known fields, plain text, sane lengths ----
const str = (v, n = 400) => (typeof v === 'string' ? v : '').slice(0, n).trim();
const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
const img = v => (/^\/img\/[a-z0-9-]{8,60}$/.test(v || '') ? v : '');
const link = v => { v = str(v, 300); return /^(https:\/\/|tel:|#)/.test(v) ? v : ''; };
function clean(c) {
  c = c && typeof c === 'object' ? c : {};
  const n = c.notice || {};
  const list = (a, f) => (Array.isArray(a) ? a.slice(0, 24).map(f) : []);
  const base = x => ({ id: str(x.id, 40) || crypto.randomUUID().slice(0, 8), on: !!x.on, start: day(x.start), end: day(x.end), img: img(x.img) });
  const ph = {};
  if (c.photos && typeof c.photos === 'object') for (const k of SLOTS) { const v = img(c.photos[k]); if (v) ph[k] = v; }
  return {
    photos: ph,
    notice: { on: !!n.on, style: n.style === 'ink' ? 'ink' : 'red', en: str(n.en, 200), ja: str(n.ja, 200), link: link(n.link), start: day(n.start), end: day(n.end) },
    events: list(c.events, x => ({ ...base(x), title_en: str(x.title_en, 120), title_ja: str(x.title_ja, 120), text_en: str(x.text_en, 600), text_ja: str(x.text_ja, 600), when_en: str(x.when_en, 80), when_ja: str(x.when_ja, 80), btn: x.btn === 'none' ? 'none' : 'call' })),
    sales: list(c.sales, x => ({ ...base(x), name_en: str(x.name_en, 100), name_ja: str(x.name_ja, 100), price: str(x.price, 30), was: str(x.was, 30), note_en: str(x.note_en, 160), note_ja: str(x.note_ja, 160) })),
    arrivals: list(c.arrivals, x => ({ ...base(x), name_en: str(x.name_en, 100), name_ja: str(x.name_ja, 100), price: str(x.price, 30), text_en: str(x.text_en, 300), text_ja: str(x.text_ja, 300) })),
    updated: new Date().toISOString()
  };
}

async function readContent(env) {
  const raw = await env.T2.get('content');
  try { return raw ? JSON.parse(raw) : EMPTY; } catch { return EMPTY; }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    // public: content for the website
    if (p === '/content' && req.method === 'GET')
      return json(req, await readContent(env), 200, { 'Cache-Control': 'public, max-age=60' });

    // public: images
    if (p.startsWith('/img/') && req.method === 'GET') {
      const { value, metadata } = await env.T2.getWithMetadata('img:' + p.slice(5), { type: 'arrayBuffer' });
      if (!value) return new Response('Not found', { status: 404 });
      return new Response(value, { headers: { 'Content-Type': (metadata && metadata.type) || 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable', 'Access-Control-Allow-Origin': '*' } });
    }

    // login
    if (p === '/login' && req.method === 'POST') {
      if (!env.ADMIN_PASSWORD) return json(req, { error: 'ADMIN_PASSWORD is not set' }, 500);
      const ip = req.headers.get('CF-Connecting-IP') || 'x';
      const fk = 'sys:fail:' + ip;
      const fails = Number((await env.T2.get(fk)) || 0);
      if (fails >= 8) return json(req, { error: 'too_many_attempts' }, 429);
      let body = {}; try { body = await req.json(); } catch {}
      if (!(await safeEqual(String(body.password || ''), env.ADMIN_PASSWORD))) {
        await env.T2.put(fk, String(fails + 1), { expirationTtl: 900 });
        return json(req, { error: 'wrong_password' }, 401);
      }
      return json(req, { token: await makeToken(env) });
    }

    // everything below needs a valid token
    if (['/content', '/upload'].includes(p) || p.startsWith('/img/')) {
      if (!(await checkToken(env, req))) return json(req, { error: 'unauthorized' }, 401);
    } else {
      return json(req, { ok: true, service: 'tomato2-content' });
    }

    if (p === '/content' && req.method === 'PUT') {
      let body; try { body = await req.json(); } catch { return json(req, { error: 'bad_json' }, 400); }
      const c = clean(body);
      const prev = await env.T2.get('content');
      if (prev) await env.T2.put('backup:' + Date.now(), prev, { expirationTtl: 60 * 60 * 24 * 60 }); // keep 60 days of backups
      await env.T2.put('content', JSON.stringify(c));
      return json(req, c);
    }

    if (p === '/upload' && req.method === 'POST') {
      const type = req.headers.get('Content-Type') || '';
      if (!/^image\/(webp|jpeg|png)$/.test(type)) return json(req, { error: 'bad_type' }, 400);
      const buf = await req.arrayBuffer();
      if (buf.byteLength > MAX_IMG) return json(req, { error: 'too_big' }, 413);
      const id = crypto.randomUUID();
      await env.T2.put('img:' + id, buf, { metadata: { type, at: Date.now() } });
      return json(req, { img: '/img/' + id });
    }

    if (p.startsWith('/img/') && req.method === 'DELETE') {
      await env.T2.delete('img:' + p.slice(5));
      return json(req, { ok: true });
    }
    return json(req, { error: 'not_found' }, 404);
  }
};
