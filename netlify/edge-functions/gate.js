// Password gate for the invitation (not the dashboard, which has its own login).
// The lock and the password are set from the dashboard and stored in Turso (settings table, password hashed).
// - Unlocked (the default): the invitation opens for anyone with the link.
// - Locked: a personal link (?stc= that exists in the guest list) opens straight away and remembers the device;
//   the plain link shows a password page, and the right password sets a cookie for 180 days.
// - Changing the password changes the cookie it expects, so everyone is asked again.
// - Photos (including the Drive gallery, /api/gallery and /api/photo) are locked too, so they can't be opened without the cookie.

const COOKIE = 'atlas_pass';
const MAX_AGE = 60 * 60 * 24 * 180;

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
// the cookie value: an HMAC keyed by the stored hash, so a new password invalidates old cookies
const token = async (stored) => {
  const key = await crypto.subtle.importKey('raw', enc.encode(stored), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode('atlas-of-us-guest')));
};
// same PBKDF2 settings as hashPassword() in netlify/lib/db.mjs
const ROUNDS = 20000;
const checkPassword = async (password, stored) => {
  const [salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: ROUNDS }, key, 256);
  return same(hex(bits), hash);
};
const same = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
const readCookie = (req) =>
  (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === COOKIE)?.[1] || '';
const setCookie = (value) => `${COOKIE}=${value}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax`;
const safeNext = (v) => (typeof v === 'string' && /^\/(?!\/)[^\s\\]*$/.test(v) && !v.startsWith('/__gate') ? v : '/');

// Turso over HTTP, same database as the functions. Returns rows as arrays of plain values, or null on any problem.
const query = async (sql, args = []) => {
  const url = Netlify.env.get('TURSO_DATABASE_URL');
  const auth = Netlify.env.get('TURSO_AUTH_TOKEN');
  if (!url || !auth) return null;
  try {
    const res = await fetch(`${url.replace(/^(libsql|turso|wss?):\/\//, 'https://').replace(/\/$/, '')}/v2/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        requests: [
          { type: 'execute', stmt: { sql, args: args.map((v) => ({ type: 'text', value: String(v) })) } },
          { type: 'close' },
        ],
      }),
    });
    if (!res.ok) return null;
    const { results } = await res.json();
    if (results[0]?.type !== 'ok') return null;
    return results[0].response.result.rows.map((row) => row.map((c) => (c.type === 'null' ? null : c.value)));
  } catch {
    return null;
  }
};

// Lock state, cached briefly so photos don't each ask the database. A change in the dashboard applies within 15 s.
let cache = { at: 0, value: null };
const lockState = async () => {
  if (Date.now() - cache.at < 15000 && cache.value) return cache.value;
  const rows = await query("SELECT key, value FROM settings WHERE key IN ('invite_locked', 'invite_pw')");
  const m = Object.fromEntries((rows || []).map(([k, v]) => [k, v]));
  const value = { locked: m.invite_locked === '1' && Boolean(m.invite_pw), stored: m.invite_pw || '' };
  cache = { at: Date.now(), value };
  return value;
};

const knownGuest = async (stc) => {
  if (!/^[a-z0-9]{6,24}$/i.test(stc || '')) return false;
  const id = /^[a-z0-9]{10}[0-9a-f]{4}$/i.test(stc) ? stc.slice(0, 10) : stc;
  const rows = await query('SELECT 1 FROM submissions WHERE id = ? LIMIT 1', [id]);
  return Boolean(rows && rows.length);
};

const page = (next, wrong) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<title>A Journey in Bloom, Ryan &amp; Crystal</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;1,400&family=Marcellus&display=swap" rel="stylesheet">
<style>
:root{--merlot:#571F35;--merlot-deep:#3f1526;--night:#1f0b13;--olive:#687354;--ivory:#F2EBDD;--champ:#C2A574;--ink:#33141f;--ink-soft:#6e4b58;--warn:#8a3a2a;
  --display:Marcellus,Georgia,serif;--text:"EB Garamond",Garamond,Georgia,serif}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;overflow-x:clip}
html{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{min-height:100svh;display:grid;place-items:center;padding:24px 18px;font:400 1.0625rem/1.5 var(--text);color:var(--ink);
  background:radial-gradient(ellipse 70% 50% at 50% 0%,#fff4dc,transparent 70%),linear-gradient(180deg,#f8f3e8,#efe6d2 60%,color-mix(in srgb,var(--olive) 24%,var(--ivory)))}
.card{width:min(100%,380px);background:var(--ivory);padding:34px 28px 28px;text-align:center;border-radius:6px;box-shadow:0 0 0 1px var(--champ),0 0 0 6px var(--ivory),0 0 0 7px color-mix(in srgb,var(--champ) 60%,transparent),0 30px 40px color-mix(in srgb,var(--night) 70%,transparent)}
.mono{width:62px;height:62px;margin:0 auto 14px;border-radius:50%;display:grid;place-items:center;border:1px solid var(--champ);box-shadow:0 0 0 4px var(--ivory),0 0 0 5px color-mix(in srgb,var(--champ) 55%,transparent);font:400 1.2rem/1 var(--display);color:var(--merlot)}
h1{margin:0;font:400 1.75rem/1.15 var(--display);color:var(--merlot);letter-spacing:-.01em}
.names{margin:4px 0 18px;color:var(--olive);font-style:italic}
p{margin:0 0 16px;color:var(--ink-soft);text-wrap:pretty}
label{display:grid;gap:6px;text-align:start;font-size:.9375rem;color:var(--ink-soft)}
input{font:400 16px/1.4 var(--text);color:var(--ink);background:#fbf7ef;border:1px solid color-mix(in srgb,var(--champ) 85%,transparent);border-radius:4px;padding:11px 12px;width:100%}
button{margin-top:14px;width:100%;min-height:48px;border:0;border-radius:999px;background:var(--merlot);color:var(--ivory);font:500 1.05rem var(--text);cursor:pointer}
button:hover{background:var(--merlot-deep)}
:is(input,button):focus-visible{outline:2px solid var(--merlot);outline-offset:2px}
.err{margin:10px 0 0;color:var(--warn);font-size:.9375rem}
</style></head>
<body><main class="card">
  <div class="mono" aria-hidden="true">R&amp;C</div>
  <h1>A Journey in Bloom</h1>
  <div class="names">Ryan &amp; Crystal</div>
  <p>This invitation is private. Please enter the password you were given with it.</p>
  <form method="POST" action="/__gate">
    <input type="hidden" name="next" value="${next.replace(/[&"<>]/g, (c) => ({ '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' })[c])}">
    <label>Password<input name="password" type="password" autocomplete="current-password" required autofocus></label>
    ${wrong ? '<p class="err" role="alert">That password isn’t right. Please try again.</p>' : ''}
    <button type="submit">Open invitation</button>
  </form>
</main></body></html>`;

const html = (body, status) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export default async (req, context) => {
  const url = new URL(req.url);
  const { locked, stored } = await lockState();
  if (!locked) return url.pathname === '/__gate' ? Response.redirect(new URL('/', url), 303) : context.next();
  const good = await token(stored);

  if (url.pathname === '/__gate') {
    if (req.method !== 'POST') return Response.redirect(new URL('/', url), 303);
    const form = await req.formData().catch(() => null);
    const next = safeNext(form?.get('next'));
    if (form && (await checkPassword(String(form.get('password') || '').trim(), stored))) {
      return new Response(null, { status: 303, headers: { location: next, 'set-cookie': setCookie(good), 'cache-control': 'no-store' } });
    }
    return html(page(next, true), 401);
  }

  if (same(readCookie(req), good)) return context.next();

  const isPage = ['/', '/index.html', '/gallery', '/gallery.html'].includes(url.pathname);
  if (isPage && (await knownGuest(url.searchParams.get('stc')))) {
    const res = await context.next();
    const out = new Response(res.body, res);
    out.headers.append('set-cookie', setCookie(good));
    out.headers.set('cache-control', 'no-store');
    return out;
  }

  if (!isPage) return new Response('Locked', { status: 401, headers: { 'cache-control': 'no-store' } });
  return html(page(url.pathname + url.search, false), 401);
};

export const config = { path: ['/', '/index.html', '/gallery', '/gallery.html', '/photos/*', '/api/photo', '/api/gallery', '/__gate'] };
