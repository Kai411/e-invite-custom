// The gallery list for the invitation (public, but behind the password gate while the invitation is locked).
//   GET /api/gallery   { photos: ['drive:<fileId>', 'https://...', ...], story: [entry|'', ...] }
//                      photos in display order, empty until the couple add links; story has one place per Our Story stage
// The couple edit the list from the dashboard (POST /api/settings with a gallery field, see settings.mjs).
import { json, configured, db } from '../lib/db.mjs';
import { readGallery, readStory } from '../lib/gallery.mjs';

export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  const empty = new Response(JSON.stringify({ photos: [], story: readStory('') }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (!configured()) return empty;
  try {
    const [{ rows }] = await db(["SELECT key, value FROM settings WHERE key IN ('gallery', 'story')"]);
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return new Response(JSON.stringify({ photos: readGallery(m.gallery), story: readStory(m.story) }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=30' },
    });
  } catch (e) {
    console.error(e);
    return empty;
  }
};

export const config = { path: '/api/gallery' };
