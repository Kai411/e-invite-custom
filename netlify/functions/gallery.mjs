// The gallery list and other dashboard-set content for the invitation (public, but behind the password gate while locked).
//   GET /api/gallery[?stc=<code>]
//     { photos: ['drive:<fileId>', 'https://...', ...], story: [entry|'', ...], rsvp_by: 'YYYY-MM-DD',
//       programme: [{ time, event, desc }, ...], story_text: [{ label, title, kicker, text, caption }, ...] }
//   photos in display order, empty until the couple add links; story has one place per Our Story stage;
//   programme is the timetable: items flagged "family only" are included only when stc is a guest flagged as family,
//   so other guests and the plain link never receive them.
// When the couple linked a Drive folder, photos added to it later are added to the end of photos (netlify/lib/folder.mjs).
// The couple edit all of this from the dashboard (POST /api/settings, see settings.mjs).
import { json, configured, db, readRsvpBy, parseStc } from '../lib/db.mjs';
import { readGallery, readStory } from '../lib/gallery.mjs';
import { readProgramme, guestProgramme } from '../lib/programme.mjs';
import { readStoryText } from '../lib/story.mjs';
import { syncFolder } from '../lib/folder.mjs';

export default async (req, context) => {
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  const body = (m, family) => JSON.stringify({ photos: readGallery(m.gallery), story: readStory(m.story), rsvp_by: readRsvpBy(m.rsvp_by), programme: guestProgramme(readProgramme(m.programme), family), story_text: readStoryText(m.story_text) });
  const empty = new Response(body({}, false), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (!configured()) return empty;
  try {
    // a linked Drive folder is checked for new photos every few minutes, after this answer when the platform allows
    const sync = syncFolder();
    if (context?.waitUntil) context.waitUntil(sync); else await sync;
    const ref = parseStc(new URL(req.url).searchParams.get('stc'));
    const [[{ rows }], guest] = await Promise.all([
      db(["SELECT key, value FROM settings WHERE key IN ('gallery', 'story', 'rsvp_by', 'programme', 'story_text')"]),
      ref ? db(['SELECT family FROM submissions WHERE id = ?', [ref.id]]).then(([r]) => r.rows[0]) : null,
    ]);
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return new Response(body(m, Number(guest?.family) === 1), {
      // private: the answer depends on the guest's link, so shared caches must not keep it
      headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=30' },
    });
  } catch (e) {
    console.error(e);
    return empty;
  }
};

export const config = { path: '/api/gallery' };
