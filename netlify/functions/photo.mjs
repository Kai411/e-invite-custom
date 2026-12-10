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

const fetchPhoto = async (id, w) => {
  for (const source of SOURCES) {
    try {
      const res = await fetch(source(id, w), { redirect: 'follow', headers: { accept: 'image/*' }, signal: AbortSignal.timeout(9000) });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !/^image\//i.test(type)) continue; // a private file answers with a sign-in page
      const body = await res.arrayBuffer();
      if (body.byteLength > 0 && body.byteLength <= LIMIT) return { body, type: type.split(';')[0].toLowerCase() };
    } catch { /* try the next address */ }
  }
  return null;
};

export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  const url = new URL(req.url);
  if (url.pathname === '/api/photo-preview' && !authorised(req)) return json({ error: 'unauthorized' }, 401);
  const id = url.searchParams.get('id') || '';
  if (!isDriveId(id)) return json({ error: 'bad_id' }, 400);
  const w = Math.min(2000, Math.max(200, Math.round((Number(url.searchParams.get('w')) || 1200) / 100) * 100));
  const photo = await fetchPhoto(id, w);
  if (!photo) return json({ error: 'not_found' }, 404);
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
