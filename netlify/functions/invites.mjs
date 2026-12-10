// Dashboard API (password required in the x-dashboard-key header).
//   GET    /api/invites            list every guest with their status
//   POST   /api/invites            { guests: [{ name, pax }] } -> creates "No Response" records and returns their links
//   PATCH  /api/invites            { id, pax } -> records the confirmed number of guests for an attending reply
//   DELETE /api/invites?id=<id>    removes one record
import { json, configured, authorised, db, cleanName, paxOf, newId, baseUrl, inviteUrl } from '../lib/db.mjs';

export default async (req) => {
  if (!Netlify.env.get('DASHBOARD_PASSWORD') || !configured()) return json({ error: 'not_configured' }, 500);
  if (!authorised(req)) return json({ error: 'unauthorized' }, 401);
  const base = baseUrl(req);
  try {
    if (req.method === 'GET') {
      const [{ rows }] = await db(['SELECT * FROM submissions ORDER BY created_at DESC']);
      return json({ base, submissions: rows });
    }

    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      const guests = (Array.isArray(body.guests) ? body.guests : [])
        .map((g) => ({ name: cleanName(g?.name), pax: paxOf(g?.pax) }))
        .filter((g) => g.name && g.pax)
        .slice(0, 300);
      if (!guests.length) return json({ error: 'no_guests' }, 400);
      const created = guests.map((g) => {
        const id = newId();
        return { id, guest_name: g.name, max_pax: g.pax, url: inviteUrl(base, id, g.name, g.pax), status: 'No Response' };
      });
      await db(...created.map((r) => [
        'INSERT INTO submissions (id, guest_name, max_pax, url, status) VALUES (?, ?, ?, ?, ?)',
        [r.id, r.guest_name, r.max_pax, r.url, r.status],
      ]));
      return json({ base, created }, 201);
    }

    if (req.method === 'PATCH') {
      // the RSVP form no longer asks for numbers: the couple call the guest, then confirm pax here
      const body = await req.json().catch(() => ({}));
      const id = String(body.id || '');
      const pax = paxOf(body.pax);
      if (!id || !pax) return json({ error: 'bad_request' }, 400);
      const [{ rows }] = await db(['SELECT status, max_pax FROM submissions WHERE id = ?', [id]]);
      if (!rows.length) return json({ error: 'not_found' }, 404);
      if (rows[0].status !== 'Attending') return json({ error: 'not_attending' }, 409);
      if (pax > rows[0].max_pax) return json({ error: 'over_max', max: rows[0].max_pax }, 400);
      await db(['UPDATE submissions SET pax = ? WHERE id = ?', [pax, id]]);
      return json({ ok: true, id, pax });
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
