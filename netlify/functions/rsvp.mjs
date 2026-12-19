// Public: the invitation's RSVP form posts here.
// Only personal links reply: a known ?stc= code updates that guest's record. Without one (the plain link) or with an
// unknown code the reply is refused (403 personal_link_required / 404 unknown_link); the plain link shows no form.
// The form asks for a name, a contact number and, when attending, how many are coming (up to the max on the link).
// The number is capped at the max saved for that guest, so editing the link can't raise it.
// A personal link replies once: after that the POST answers 409 already_replied with the saved reply,
// and the invitation shows a link to the guest page instead of the form. The couple can reopen it from the dashboard.
// An attending reply gets a check-in code (the QR on the guest page and PDF), returned as `code`.
// POST { id, msg } (no att): the message board. A guest who declined leaves a note for the couple (up to 1000
// characters); sending again replaces it. Only a "Not Attending" reply can, otherwise 409 not_declined.
import { json, configured, db, paxOf, parseStc, seal, checkinCode, replyOf } from '../lib/db.mjs';

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

export default async (req) => {
  if (!configured()) return json({ error: 'not_configured' }, 500);

  // GET ?stc=...: the saved max guests and name (used when the invitation spots an edited link),
  // and the reply once there is one: { guest_name, max_pax, reply: { attending, name, phone, pax, at, code } | null }
  if (req.method === 'GET') {
    const ref = parseStc(new URL(req.url).searchParams.get('stc'));
    if (!ref) return json({ error: 'bad_request' }, 400);
    try {
      const [{ rows }] = await db(['SELECT * FROM submissions WHERE id = ?', [ref.id]]);
      return rows.length ? json({ guest_name: rows[0].guest_name, max_pax: rows[0].max_pax, reply: await replyOf(rows[0]) }) : json({ error: 'not_found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'database' }, 502);
    }
  }
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const b = await req.json().catch(() => null);
  if (!b) return json({ error: 'bad_request' }, 400);
  if (b.hp) return json({ ok: true }); // honeypot filled: quietly ignore bots

  if (b.msg !== undefined && b.att === undefined) {
    const msg = String(b.msg ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 1000);
    const ref = parseStc(b.id);
    if (!msg || !ref) return json({ error: 'invalid' }, 400);
    try {
      const [{ changes }] = await db(["UPDATE submissions SET message = ?, message_at = ? WHERE id = ? AND status = 'Not Attending'", [msg, new Date().toISOString(), ref.id]]);
      if (changes) return json({ ok: true, message: msg });
      const [{ rows }] = await db(['SELECT status FROM submissions WHERE id = ?', [ref.id]]);
      return rows.length ? json({ error: 'not_declined' }, 409) : json({ error: 'unknown_link' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'database' }, 502);
    }
  }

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
      const [{ rows }] = await db(['SELECT * FROM submissions WHERE id = ?', [id]]);
      if (rows.length) {
        if (rows[0].status !== 'No Response') return json({ error: 'already_replied', reply: await replyOf(rows[0]) }, 409);
        // the saved max always wins; a seal that doesn't match the saved max means the link was edited
        if (ref.seal && ref.seal !== seal(id, rows[0].max_pax)) console.warn('rsvp: edited link for', id);
        const pax = attending ? Math.min(paxOf(b.gs) || 1, rows[0].max_pax) : 0;
        // only a record still waiting for its reply is updated, so two replies sent at once can't both land
        const [{ changes }] = await db([
          "UPDATE submissions SET status = ?, pax = ?, name = ?, email = ?, phone = ?, suggestion = ?, responded_at = ? WHERE id = ? AND status = 'No Response'",
          [status, pax, name, email, phone, suggestion, now, id],
        ]);
        if (!changes) {
          const [{ rows: [r] }] = await db(['SELECT * FROM submissions WHERE id = ?', [id]]);
          return json({ error: 'already_replied', reply: await replyOf(r) }, 409);
        }
        return json({ ok: true, pax, at: now, code: attending ? await checkinCode(id) : null });
      }
    }
    // only personal links can reply (kai, 2026-12-14): the plain link has no form, and a code that isn't on the list is turned away
    return id ? json({ error: 'unknown_link' }, 404) : json({ error: 'personal_link_required' }, 403);
  } catch (e) {
    console.error(e);
    return json({ error: 'database' }, 502);
  }
};

export const config = { path: '/api/rsvp' };
