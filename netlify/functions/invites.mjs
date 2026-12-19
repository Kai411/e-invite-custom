// Dashboard API (password required in the x-dashboard-key header).
//   GET    /api/invites            list every guest with their status
//   POST   /api/invites            { guests: [{ name, pax, family?, side? }] } -> creates "No Response" records and returns their links
//   PATCH  /api/invites            { id, pax?, family?, side? } -> pax: confirmed number of guests for an attending reply;
//                                  family: true/false marks the guest as a family member (any status);
//                                  side: 'Ryan' | 'Crystal' | null, whose side the guest is on (angpao goes to that side)
//   PATCH  /api/invites            { id, reopen: true } -> back to "No Response" so the guest can reply again from their link
//                                  (a personal link replies once; the guest page asks guests to contact the couple for changes)
//   DELETE /api/invites?id=<id>    removes one record
import { json, configured, authorised, db, cleanName, paxOf, familyOf, sideOf, newId, baseUrl, inviteUrl, withBaseRow } from '../lib/db.mjs';

export default async (req) => {
  if (!Netlify.env.get('DASHBOARD_PASSWORD') || !configured()) return json({ error: 'not_configured' }, 500);
  if (!authorised(req)) return json({ error: 'unauthorized' }, 401);
  const base = baseUrl(req);
  try {
    if (req.method === 'GET') {
      const [{ rows }] = await db(['SELECT * FROM submissions ORDER BY created_at DESC']);
      return json({ base, submissions: rows.map((r) => withBaseRow(r, base)) });
    }

    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const guests = (Array.isArray(body.guests) ? body.guests : [])
        .map((g) => ({ name: cleanName(g?.name), pax: paxOf(g?.pax), family: familyOf(g?.family), side: sideOf(g?.side) }))
        .filter((g) => g.name && g.pax)
        .slice(0, 300);
      if (!guests.length) return json({ error: 'no_guests' }, 400);
      const created = guests.map((g) => {
        const id = newId();
        return { id, guest_name: g.name, max_pax: g.pax, url: inviteUrl(base, id, g.name, g.pax), status: 'No Response', family: g.family, angpao: g.side };
      });
      await db(...created.map((r) => [
        'INSERT INTO submissions (id, guest_name, max_pax, url, status, family, angpao) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [r.id, r.guest_name, r.max_pax, r.url, r.status, r.family, r.angpao],
      ]));
      return json({ base, created }, 201);
    }

    if (req.method === 'PATCH') {
      // the RSVP form no longer asks for numbers: the couple call the guest, then confirm pax here
      const body = await req.json().catch(() => ({}));
      const id = String(body.id || '');
      if (body.reopen === true) {
        const [{ changes }] = await db(["UPDATE submissions SET status = 'No Response', pax = NULL, responded_at = NULL, attended = NULL WHERE id = ?", [id]]);
        if (!changes) return json({ error: 'not_found' }, 404);
        const [{ rows: [row] }] = await db(['SELECT * FROM submissions WHERE id = ?', [id]]);
        return json({ ok: true, id, row: withBaseRow(row, base) });
      }
      const hasPax = body.pax !== undefined && body.pax !== null;
      const hasFamily = typeof body.family === 'boolean' || body.family === 0 || body.family === 1;
      const hasSide = 'side' in body;
      const pax = paxOf(body.pax);
      if (hasSide && body.side !== null && !sideOf(body.side)) return json({ error: 'bad_request' }, 400);
      if (!id || (!hasPax && !hasFamily && !hasSide) || (hasPax && !pax)) return json({ error: 'bad_request' }, 400);
      const [{ rows }] = await db(['SELECT status, max_pax FROM submissions WHERE id = ?', [id]]);
      if (!rows.length) return json({ error: 'not_found' }, 404);
      const out = { ok: true, id };
      if (hasPax) {
        if (rows[0].status !== 'Attending') return json({ error: 'not_attending' }, 409);
        if (pax > rows[0].max_pax) return json({ error: 'over_max', max: rows[0].max_pax }, 400);
        await db(['UPDATE submissions SET pax = ? WHERE id = ?', [pax, id]]);
        out.pax = pax;
      }
      if (hasFamily) {
        out.family = familyOf(body.family);
        await db(['UPDATE submissions SET family = ? WHERE id = ?', [out.family, id]]);
      }
      if (hasSide) {
        out.angpao = sideOf(body.side);
        await db(['UPDATE submissions SET angpao = ? WHERE id = ?', [out.angpao, id]]);
      }
      return json(out);
    }

    if (req.method === 'DELETE') {
      const id = new URL(req.url).searchParams.get('id') || '';
      const [{ changes }] = await db(['DELETE FROM submissions WHERE id = ?', [id]]);
      return json({ deleted: changes });
    }

    return json({ error: 'method_not_allowed' }, 405);
  } catch (e) {
    console.error(e);
    return json({ error: 'database' }, 502);
  }
};

export const config = { path: '/api/invites' };
