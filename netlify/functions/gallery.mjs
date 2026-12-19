// The gallery list and other dashboard-set content for the invitation (public, but behind the password gate while locked).
//   GET /api/gallery[?stc=<code>]
//     { photos: ['drive:<fileId>', 'https://...', ...], story: [entry|'', ...], rsvp_by: 'YYYY-MM-DD',
//       programme: [{ time, event, desc }, ...], story_text: [{ label, title, kicker, text, caption }, ...],
//       faq: [{ q, a }, ...] }
//   photos in display order, empty until the couple add links; story has one place per Our Story stage;
//   programme is the timetable: items flagged "family only" are included only when stc is a guest flagged as family,
//   so other guests and the plain link never receive them.
// New photos in a linked Drive folder are added only when the couple press "Pull new photos" (netlify/lib/folder.mjs).
// The couple edit all of this from the dashboard (POST /api/settings, see settings.mjs).
import { json, configured, db, readRsvpBy, parseStc } from '../lib/db.mjs';
import { readGallery, readStory } from '../lib/gallery.mjs';
import { readProgramme, guestProgramme } from '../lib/programme.mjs';
import { readStoryText } from '../lib/story.mjs';
import { readFaq } from '../lib/faq.mjs';

export default async (req) => {
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  const body = (m, family) => JSON.stringify({ photos: readGallery(m.gallery), story: readStory(m.story), rsvp_by: readRsvpBy(m.rsvp_by), programme: guestProgramme(readProgramme(m.programme), family), story_text: readStoryText(m.story_text), faq: readFaq(m.faq) });
  const empty = new Response(body({}, false), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (!configured()) return empty;
  try {
    const ref = parseStc(new URL(req.url).searchParams.get('stc'));
    const [[{ rows }], guest] = await Promise.all([
      db(["SELECT key, value FROM settings WHERE key IN ('gallery', 'story', 'rsvp_by', 'programme', 'story_text', 'faq')"]),
      ref ? db(['SELECT family FROM submissions WHERE id = ?', [ref.id]]).then(([r]) => r.rows[0]) : null,
    ]);
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return new Response(body(m, Number(guest?.family) === 1), {
      // private: the answer depends on the guest's link, so shared caches must not keep it
      headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=30' },
    });
  } catch (e) {
    console.error(e);
    // the database didn't answer: the defaults still come back, with 503 so the page asks again a moment later
    return new Response(body({}, false), { status: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'retry-after': '2' } });
  }
};

export const config = { path: '/api/gallery' };
