// Serves a Google Drive photo to the invitation, so the guest's browser never talks to Google directly.
//   GET /api/photo?id=<driveFileId>&w=<width>           the photo, resized by Google to about w pixels wide
//   GET /api/photo-preview?id=...&w=...                 the same, for the dashboard (needs the x-dashboard-key header)
// The file must be shared as "Anyone with the link". The answer is cached on Netlify's CDN, so Google is asked
// about once per photo and size. When the lock is on, /api/photo sits behind the same password gate as the page.
import { json, authorised } from '../lib/db.mjs';
import { isDriveId } from '../lib/gallery.mjs';

const SOURCES = [
  (id, w) => `https://lh3.googleusercontent.com/d/${id}=w${w}`,
  (id, w) => `https://drive.google.com/thumbnail?id=${id}&sz=w${w}`,
];
const LIMIT = 5.5 * 1024 * 1024; // Netlify Functions answer at most about 6 MB

// Netlify stops a function after about 10 seconds, so every try shares one 8.5 s budget (two tries at 9 s each used to run
// past it and the guest got a failed photo). Google sometimes turns a request away for a moment (429, 5xx, a slow answer):
// that counts as "busy", is tried once more, and is answered with 503 so the page asks again, never cached as missing.
const BUDGET = 8500;
const fetchPhoto = async (id, w) => {
  const end = Date.now() + BUDGET;
  let busy = false;
  const tries = [...SOURCES, SOURCES[0]];
  for (let k = 0; k < tries.length; k++) {
    if (k === tries.length - 1 && !busy) break; // the second round is only for a busy answer, not for a private file
    const left = end - Date.now();
    if (left < 800) { busy = true; break; }
    try {
      const res = await fetch(tries[k](id, w), { redirect: 'follow', headers: { accept: 'image/*' }, signal: AbortSignal.timeout(Math.min(k ? left : 5500, left)) });
      const type = res.headers.get('content-type') || '';
      if (res.status === 429 || res.status >= 500) { busy = true; continue; }
      if (!res.ok || !/^image\//i.test(type)) continue; // a private file answers with a sign-in page
      const body = await res.arrayBuffer();
      if (body.byteLength > 0 && body.byteLength <= LIMIT) return { body, type: type.split(';')[0].toLowerCase() };
    } catch { busy = true; /* timed out or the connection dropped: try the next address */ }
  }
  return { busy };
};

export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  const url = new URL(req.url);
  if (url.pathname === '/api/photo-preview' && !authorised(req)) return json({ error: 'unauthorized' }, 401);
  const id = url.searchParams.get('id') || '';
  if (!isDriveId(id)) return json({ error: 'bad_id' }, 400);
  const w = Math.min(2000, Math.max(200, Math.round((Number(url.searchParams.get('w')) || 1200) / 100) * 100));
  const photo = await fetchPhoto(id, w);
  if (!photo.body) {
    if (photo.busy) return new Response(JSON.stringify({ error: 'busy' }), { status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'retry-after': '2' } });
    return json({ error: 'not_found' }, 404);
  }
  const preview = url.pathname === '/api/photo-preview';
  return new Response(photo.body, {
    headers: {
      'content-type': photo.type,
      'cache-control': preview ? 'no-store' : 'private, max-age=3600',
      ...(preview ? {} : { 'netlify-cdn-cache-control': 'public, max-age=21600, stale-while-revalidate=86400' }),
    },
  });
};

export const config = { path: ['/api/photo', '/api/photo-preview'] };
