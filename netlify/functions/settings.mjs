// Dashboard API for the invitation lock and the gallery (password required in the x-dashboard-key header).
//   GET  /api/settings                                    { locked, has_password, gallery: [entries], story: [entry|''], rsvp_by, programme: [items], story_text: [stages], faq: [{ q, a }] }
//   POST /api/settings { password?, locked?, gallery?, gallery_known?, story?, rsvp_by?, programme?, story_text?, faq? }
//                                                         set a new invitation password, lock or unlock, and/or replace
//                                                         the gallery with the pasted Google Drive links (text or array;
//                                                         400 bad_links with the lines it couldn't read, nothing saved),
//                                                         and/or the timeline photos (array, one link or '' per story stage),
//                                                         and/or the reply-by date (rsvp_by 'YYYY-MM-DD'; 400 bad_date),
//                                                         and/or the timetable (programme: [{ time, event, desc, family }];
//                                                         400 bad_programme with the rows it couldn't save, nothing saved)
//                                                         and/or the Our Story words (story_text: [{ label, title, kicker, text, caption }]
//                                                         one per stage; 400 bad_story_text when too long, nothing saved)
//                                                         and/or the FAQ (faq: [{ q, a }]; 400 bad_faq with the rows it couldn't save)
// A new password gets a new salt, so everyone who opened the invitation with the old one is asked again.
import { json, configured, authorised, db, getSettings, putSetting, hashPassword, readRsvpBy } from '../lib/db.mjs';
import { parseGallery, parseStory, readGallery, MAX_PHOTOS } from '../lib/gallery.mjs';
import { parseProgramme } from '../lib/programme.mjs';
import { parseFaq } from '../lib/faq.mjs';
import { parseStoryText } from '../lib/story.mjs';

export default async (req) => {
  if (!Netlify.env.get('DASHBOARD_PASSWORD') || !configured()) return json({ error: 'not_configured' }, 500);
  if (!authorised(req)) return json({ error: 'unauthorized' }, 401);
  try {
    if (req.method === 'GET') return json(await getSettings());
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const b = await req.json().catch(() => ({}));
    if (typeof b.password === 'string') {
      const pw = b.password.trim();
      if (pw.length < 4 || pw.length > 64) return json({ error: 'password_length' }, 400);
      await putSetting('invite_pw', hashPassword(pw));
    }
    if (typeof b.gallery === 'string' || Array.isArray(b.gallery)) {
      const { photos, bad } = parseGallery(b.gallery);
      if (bad.length) return json({ error: 'bad_links', bad }, 400);
      // gallery_known: the list the dashboard was showing. Photos saved since (by a folder pull) are kept at the end.
      if (Array.isArray(b.gallery_known)) {
        const known = new Set(parseGallery(b.gallery_known).photos);
        const [{ rows }] = await db(["SELECT value FROM settings WHERE key = 'gallery'"]);
        for (const e of readGallery(rows[0]?.value)) if (!known.has(e) && !photos.includes(e) && photos.length < MAX_PHOTOS) photos.push(e);
      }
      if (photos.length > MAX_PHOTOS) return json({ error: 'too_many', max: MAX_PHOTOS }, 400);
      await putSetting('gallery', JSON.stringify(photos));
    }
    if (Array.isArray(b.story)) {
      const { story, bad } = parseStory(b.story);
      if (bad.length) return json({ error: 'bad_links', bad }, 400);
      await putSetting('story', JSON.stringify(story));
    }
    if (typeof b.rsvp_by === 'string') {
      const v = b.rsvp_by.trim();
      if (readRsvpBy(v) !== v) return json({ error: 'bad_date' }, 400);
      await putSetting('rsvp_by', v);
    }
    if (Array.isArray(b.programme)) {
      const { items, bad } = parseProgramme(b.programme);
      if (bad.length) return json({ error: 'bad_programme', bad }, 400);
      await putSetting('programme', JSON.stringify(items));
    }
    if (Array.isArray(b.faq)) {
      const { items, bad } = parseFaq(b.faq);
      if (bad.length) return json({ error: 'bad_faq', bad }, 400);
      await putSetting('faq', JSON.stringify(items));
    }
    if (Array.isArray(b.story_text)) {
      const { items, bad } = parseStoryText(b.story_text);
      if (bad.length) return json({ error: 'bad_story_text', bad }, 400);
      await putSetting('story_text', JSON.stringify(items));
    }
    if (typeof b.locked === 'boolean') {
      if (b.locked && !(await getSettings()).has_password) return json({ error: 'no_password' }, 400);
      await putSetting('invite_locked', b.locked ? '1' : '0');
    }
    return json(await getSettings());
  } catch (e) {
    console.error(e);
    return json({ error: 'database' }, 502);
  }
};

export const config = { path: '/api/settings' };
