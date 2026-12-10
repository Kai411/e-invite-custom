// Public: the invitation's RSVP form posts here.
// With a known ?stc= code it updates that guest's record; without one (the plain link) it adds a new row.
// The form only asks for a name and a contact number: the couple confirm the number of guests and dietary needs
// personally, so an attending reply saves pax as NULL ("to confirm") and the dashboard fills it in later.
import { json, configured, db, cleanName, paxOf, newId, parseStc, seal } from '../lib/db.mjs';

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

export default async (req) => {
  if (!configured()) return json({ error: 'not_configured' }, 500);

  // GET ?stc=...: the saved max guests and name, used when the invitation spots an edited link
  if (req.method === 'GET') {
    const ref = parseStc(new URL(req.url).searchParams.get('stc'));
    if (!ref) return json({ error: 'bad_request' }, 400);
    try {
      const [{ rows }] = await db(['SELECT guest_name, max_pax FROM submissions WHERE id = ?', [ref.id]]);
      return rows.length ? json(rows[0]) : json({ error: 'not_found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'database' }, 502);
    }
  }
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const b = await req.json().catch(() => null);
  if (!b) return json({ error: 'bad_request' }, 400);
  if (b.hp) return json({ ok: true }); // honeypot filled: quietly ignore bots

  const name = text(b.nm, 80);
  if (!name) return json({ error: 'invalid' }, 400);
  const attending = b.att === 'yes';
  const status = attending ? 'Attending' : 'Not Attending';
  // contact number: required when attending, optional when declining, checked whenever it's given
  const phone = text(b.ph, 24) || null;
  if ((attending || phone) && !(/^\+?[\d\s()\-]{7,24}$/.test(phone || '') && (phone.match(/\d/g) || []).length >= 7)) return json({ error: 'invalid_phone' }, 400);
  // older pages may still send these; keep them if present
  const email = text(b.em, 120) || null;
  const suggestion = text(b.sg, 1000) || null;
  const now = new Date().toISOString();

  try {
    const ref = parseStc(b.id);
    const id = ref?.id || '';
    if (id) {
      const [{ rows }] = await db(['SELECT max_pax FROM submissions WHERE id = ?', [id]]);
      if (rows.length) {
        // the saved max always wins; a seal that doesn't match the saved max means the link was edited
        if (ref.seal && ref.seal !== seal(id, rows[0].max_pax)) console.warn('rsvp: edited link for', id);
        const pax = attending ? (paxOf(b.gs) ? Math.min(paxOf(b.gs), rows[0].max_pax) : null) : 0;
        await db([
          'UPDATE submissions SET status = ?, pax = ?, name = ?, email = ?, phone = ?, suggestion = ?, responded_at = ? WHERE id = ?',
          [status, pax, name, email, phone, suggestion, now, id],
        ]);
        return json({ ok: true, pax });
      }
    }
    // plain link, or a code that isn't in the list: keep the reply as a new row
    const max = paxOf(b.max) || 5;
    const pax = attending ? (paxOf(b.gs) ? Math.min(paxOf(b.gs), max) : null) : 0;
    await db([
      'INSERT INTO submissions (id, guest_name, max_pax, url, status, pax, name, email, phone, suggestion, responded_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)',
      [newId(), cleanName(b.guest) || cleanName(name) || 'Guest', max, status, pax, name, email, phone, suggestion, now],
    ]);
    return json({ ok: true, pax });
  } catch (e) {
    console.error(e);
    return json({ error: 'database' }, 502);
  }
};

export const config = { path: '/api/rsvp' };
