// Dashboard API for the Attendance List tab (password required in the x-dashboard-key header).
//   GET   /api/attendance            { venue: [{id, label?, x, y, w, h}], grid, seats, tables, ceremony_max }
//   POST  /api/attendance { venue }  save the seating plan layout (grid cells; 400 bad_layout if it doesn't fit)
//   POST  /api/attendance { reset }  back to the preset layout
//   POST  /api/attendance { checkin, lookup? } reception scanned a guest's QR (or typed its code)
//                                    lookup: true only finds the guest -> { row, already } and marks nothing (the dashboard
//                                    shows the guest, then "Mark attendance" sends PATCH { id, attended: true });
//                                    without lookup it also marks that invitation arrived.
//                                    already: it was marked before; 404 unknown_code; 409 not_attending { row }
//   PATCH /api/attendance { id, attended?, angpao?, ceremony_pax?, table? }
//                                    update one attending invitation: attended (bool), angpao ('Ryan' | 'Crystal' | null; normally preset on the guest via /api/invites side),
//                                    ceremony_pax (solemnisation seats, 0 to the RSVP's pax; 409 ceremony_full past 80 in total), table (1-20 or null; 409 table_full past 10)
// Pax counted for an invitation = the confirmed pax, or its max pax until the couple confirm it.
// Guest rows themselves come from GET /api/invites (SELECT * carries the new columns).
import { json, configured, authorised, db, putSetting, parseCheckin } from '../lib/db.mjs';
import { readVenue, parseVenue, GRID, SEATS, TABLES, CEREMONY_MAX } from '../lib/venue.mjs';

const PAX = 'COALESCE(pax, max_pax)';
const layout = async () => {
  const [{ rows }] = await db(["SELECT value FROM settings WHERE key = 'venue'"]);
  return { venue: readVenue(rows[0]?.value), grid: GRID, seats: SEATS, tables: TABLES, ceremony_max: CEREMONY_MAX };
};

export default async (req) => {
  if (!Netlify.env.get('DASHBOARD_PASSWORD') || !configured()) return json({ error: 'not_configured' }, 500);
  if (!authorised(req)) return json({ error: 'unauthorized' }, 401);
  try {
    if (req.method === 'GET') return json(await layout());

    if (req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      if ('checkin' in b) {
        const code = parseCheckin(b.checkin);
        const [{ rows }] = code ? await db(['SELECT * FROM submissions WHERE checkin = ?', [code]]) : [{ rows: [] }];
        if (!rows.length) return json({ error: 'unknown_code' }, 404);
        const r = rows[0];
        if (r.status !== 'Attending') return json({ error: 'not_attending', row: r }, 409);
        if (r.attended || b.lookup === true) return json({ row: r, already: Boolean(r.attended) });
        await db(['UPDATE submissions SET attended = 1 WHERE id = ?', [r.id]]);
        return json({ row: { ...r, attended: 1 }, already: false });
      }
      if (b.reset === true) await db(["DELETE FROM settings WHERE key = 'venue'"]);
      else {
        const venue = parseVenue(b.venue);
        if (!venue) return json({ error: 'bad_layout' }, 400);
        await putSetting('venue', JSON.stringify(venue));
      }
      return json(await layout());
    }

    if (req.method === 'PATCH') {
      const b = await req.json().catch(() => ({}));
      const id = String(b.id || '');
      const [{ rows }] = await db([`SELECT id, status, ${PAX} AS seats FROM submissions WHERE id = ?`, [id]]);
      if (!rows.length) return json({ error: 'not_found' }, 404);
      if (rows[0].status !== 'Attending') return json({ error: 'not_attending' }, 409);
      const seats = rows[0].seats;
      const sets = [];
      const args = [];
      if (typeof b.attended === 'boolean') { sets.push('attended = ?'); args.push(b.attended ? 1 : 0); }
      if ('angpao' in b) {
        if (![null, 'Ryan', 'Crystal'].includes(b.angpao)) return json({ error: 'bad_request' }, 400);
        sets.push('angpao = ?'); args.push(b.angpao);
      }
      if ('ceremony_pax' in b) {
        const n = b.ceremony_pax;
        if (!(Number.isInteger(n) && n >= 0 && n <= seats)) return json({ error: 'over_pax', pax: seats }, 400);
        if (n > 0) {
          const [{ rows: [c] }] = await db([`SELECT COALESCE(SUM(MIN(COALESCE(ceremony_pax, 0), ${PAX})), 0) AS n FROM submissions WHERE status = 'Attending' AND id <> ?`, [id]]);
          if (c.n + n > CEREMONY_MAX) return json({ error: 'ceremony_full', used: c.n, max: CEREMONY_MAX }, 409);
        }
        sets.push('ceremony_pax = ?'); args.push(n);
      }
      if ('table' in b) {
        const t = b.table;
        if (t !== null && !(Number.isInteger(t) && t >= 1 && t <= TABLES)) return json({ error: 'bad_request' }, 400);
        if (t !== null) {
          const [{ rows: [c] }] = await db([`SELECT COALESCE(SUM(${PAX}), 0) AS n FROM submissions WHERE status = 'Attending' AND table_no = ? AND id <> ?`, [t, id]]);
          if (c.n + seats > SEATS) return json({ error: 'table_full', used: c.n, seats: SEATS }, 409);
        }
        sets.push('table_no = ?'); args.push(t);
      }
      if (!sets.length) return json({ error: 'bad_request' }, 400);
      await db([`UPDATE submissions SET ${sets.join(', ')} WHERE id = ?`, [...args, id]]);
      const [{ rows: [r] }] = await db(['SELECT * FROM submissions WHERE id = ?', [id]]);
      return json({ ok: true, row: r });
    }

    return json({ error: 'method_not_allowed' }, 405);
  } catch (e) {
    console.error(e);
    return json({ error: 'database' }, 502);
  }
};

export const config = { path: '/api/attendance' };
