// Shared helpers for the Netlify Functions: Turso over HTTP (no SDK needed), auth and link building.
// Environment variables (Netlify > Site configuration > Environment variables):
//   TURSO_DATABASE_URL  libsql://<db>-<org>.turso.io   (turso db show <db> --url)
//   TURSO_AUTH_TOKEN    database token                 (turso db tokens create <db>)
//   DASHBOARD_PASSWORD  password for /dashboard
//   GOOGLE_API_KEY      optional, Drive API key for the dashboard's folder sync (see README)
//   INVITE_BASE_URL     optional, e.g. https://ryan-crystal-invitation.netlify.app (defaults to the site the dashboard runs on)
import { createHash, timingSafeEqual, randomInt, randomBytes, pbkdf2Sync } from 'node:crypto';
import { readGallery, readStory, readFolder, folderInfo } from './gallery.mjs';
import { readProgramme } from './programme.mjs';
import { readFaq } from './faq.mjs';
import { readStoryText } from './story.mjs';

export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

export const configured = () =>
  Boolean(Netlify.env.get('TURSO_DATABASE_URL') && Netlify.env.get('TURSO_AUTH_TOKEN'));

// true when the request carries the dashboard password (compared in constant time)
export const authorised = (req) => {
  const password = Netlify.env.get('DASHBOARD_PASSWORD');
  if (!password) return false;
  const h = (v) => createHash('sha256').update(String(v)).digest();
  return timingSafeEqual(h(req.headers.get('x-dashboard-key') || ''), h(password));
};

const arg = (v) =>
  v === null || v === undefined
    ? { type: 'null' }
    : Number.isInteger(v)
      ? { type: 'integer', value: String(v) }
      : { type: 'text', value: String(v) };

const cell = (c) => (c.type === 'null' ? null : c.type === 'integer' ? Number(c.value) : c.value);

// Run statements in order on one connection. Each item: [sql, args?]. Returns one result per statement.
export const run = async (...stmts) => {
  const base = Netlify.env.get('TURSO_DATABASE_URL').replace(/^(libsql|turso|wss?):\/\//, 'https://').replace(/\/$/, '');
  const res = await fetch(`${base}/v2/pipeline`, {
    method: 'POST',
    headers: { authorization: `Bearer ${Netlify.env.get('TURSO_AUTH_TOKEN')}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      requests: [
        ...stmts.map(([sql, args = []]) => ({ type: 'execute', stmt: { sql, args: args.map(arg) } })),
        { type: 'close' },
      ],
    }),
  });
  if (!res.ok) throw new Error(`turso_http_${res.status}`);
  const { results } = await res.json();
  return results.slice(0, stmts.length).map((r) => {
    if (r.type !== 'ok') throw new Error(r.error?.message || 'turso_error');
    const { cols, rows, affected_row_count } = r.response.result;
    return {
      rows: rows.map((row) => Object.fromEntries(row.map((c, i) => [cols[i].name, cell(c)]))),
      changes: affected_row_count,
    };
  });
};

// Create the table on the first call of each cold start (CREATE ... IF NOT EXISTS is cheap).
// Keep in step with db/schema.sql.
let ready = null;
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS submissions ( id TEXT PRIMARY KEY, guest_name TEXT NOT NULL, max_pax INTEGER NOT NULL CHECK (max_pax BETWEEN 1 AND 20), url TEXT, status TEXT NOT NULL DEFAULT 'No Response' CHECK (status IN ('No Response', 'Attending', 'Not Attending')), pax INTEGER, name TEXT, email TEXT, phone TEXT, suggestion TEXT, family INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), responded_at TEXT )`,
  `CREATE INDEX IF NOT EXISTS submissions_status ON submissions (status)`,
  `CREATE TABLE IF NOT EXISTS settings ( key TEXT PRIMARY KEY, value TEXT )`,
];
// Columns added after launch: add them to older tables, ignoring "already there".
const MIGRATIONS = [
  'ALTER TABLE submissions ADD COLUMN phone TEXT',
  // family = 1 marks a family member (sees family-only programme items)
  'ALTER TABLE submissions ADD COLUMN family INTEGER NOT NULL DEFAULT 0',
  // Attendance List tab (netlify/functions/attendance.mjs)
  'ALTER TABLE submissions ADD COLUMN attended INTEGER',
  'ALTER TABLE submissions ADD COLUMN angpao TEXT',
  'ALTER TABLE submissions ADD COLUMN ceremony INTEGER',
  'ALTER TABLE submissions ADD COLUMN table_no INTEGER',
  // solemnisation seats per RSVP (0..its pax); replaces the earlier yes/no `ceremony` tick
  'ALTER TABLE submissions ADD COLUMN ceremony_pax INTEGER',
  // a ticked RSVP from before becomes "all its pax"; the tick is cleared so this only ever runs once per row
  'UPDATE submissions SET ceremony_pax = COALESCE(pax, max_pax), ceremony = NULL WHERE ceremony = 1',
  // check-in pass: a random code per attending reply, shown as a QR on the guest page and the PDF (see checkinCode below)
  'ALTER TABLE submissions ADD COLUMN checkin TEXT',
  'CREATE UNIQUE INDEX IF NOT EXISTS submissions_checkin ON submissions (checkin)',
  // message board: a guest who declined can leave a note for the couple (shown in the dashboard's Replies)
  'ALTER TABLE submissions ADD COLUMN message TEXT',
  'ALTER TABLE submissions ADD COLUMN message_at TEXT',
];
const setup = async () => {
  await run(...SCHEMA.map((s) => [s]));
  for (const m of MIGRATIONS) await run([m]).catch((e) => { if (!/duplicate column/i.test(e.message)) throw e; });
};
export const db = async (...stmts) => {
  ready ||= setup().catch((e) => { ready = null; throw e; });
  await ready;
  return run(...stmts);
};

// Same rules as the invitation page (index.html): allowed name characters and the sta hex code.
// Any word with a colon or www. is a pasted link ("HTTPS://…"), not part of a name, so it is dropped.
export const cleanName = (v) =>
  String(v ?? '').replace(/\S*(?::|www\.)\S*/gi, ' ').replace(/_/g, ' ').replace(/[^\p{L}\p{M}\p{N}\s&'’.\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 48);
export const encodeMax = (n) => (((n << 8) | ((n * 167 + 91) & 255)) ^ 0x5a3c).toString(16).padStart(4, '0');
// family flag from a request body: true/1/'1'/'on' -> 1, anything else -> 0
export const familyOf = (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'on' ? 1 : 0);
// angpao side preset on the guest (stored in submissions.angpao): 'Ryan' | 'Crystal' | null
export const sideOf = (v) => (v === 'Ryan' || v === 'Crystal' ? v : null);
export const paxOf = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 20 ? n : null; };

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newId = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

// Check-in pass: 8 random characters from ALPHABET (about 40 bits), stored lowercase in submissions.checkin.
// It is separate from the record id, so a shared photo of the QR never reveals the guest's personal link,
// and it only means something to the password-protected dashboard (POST /api/attendance { checkin }).
// The QR and the PDF show it as "RC-ABCD-EFGH"; parseCheckin accepts that, "ABCD EFGH", or a bare code.
export const newCheckin = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const parseCheckin = (v) => {
  let s = String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (s.length === 10 && s.startsWith('rc')) s = s.slice(2);
  return /^[a-hjkmnp-z2-9]{8}$/.test(s) ? s : null;
};
// the guest's check-in code, made the first time it is needed (attending replies only)
export const checkinCode = async (id) => {
  for (let i = 0; i < 3; i++) {
    const [{ rows }] = await db(['SELECT checkin FROM submissions WHERE id = ?', [id]]);
    if (!rows.length) return null;
    if (rows[0].checkin) return rows[0].checkin;
    // a clash with another guest's code (unique index) just tries a new one
    await db(['UPDATE submissions SET checkin = ? WHERE id = ? AND checkin IS NULL', [newCheckin(), id]]).catch((e) => { if (!/unique/i.test(e.message)) throw e; });
  }
  return null;
};

// What a personal link may know about its own reply (GET /api/rsvp?stc= and a repeat POST): enough to show the guest page again.
export const replyOf = async (row) => {
  if (!row || row.status === 'No Response') return null;
  const attending = row.status === 'Attending';
  return { attending, name: row.name || row.guest_name, phone: row.phone || '', pax: attending ? (row.pax ?? null) : 0, at: row.responded_at || null, code: attending ? await checkinCode(row.id) : null, message: attending ? '' : (row.message || '') };
};

export const baseUrl = (req) => {
  const env = Netlify.env.get('INVITE_BASE_URL');
  try { return new URL(env || new URL(req.url).origin).origin; } catch { return new URL(req.url).origin; }
};

// stc = record id + a 4-hex seal of (id, max guests). The invitation checks the seal against sta,
// so an edited sta is spotted before the guest replies. Keep in step with seal() in index.html.
export const seal = (id, n) => {
  let h = 0x811c9dc5;
  for (const c of `${id}:${n}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h & 0xffff).toString(16).padStart(4, '0');
};

// Accepts a sealed stc (14 characters) or an older unsealed one (the bare id).
export const parseStc = (v) => {
  const s = String(v || '');
  if (!/^[a-z0-9]{6,24}$/i.test(s)) return null;
  return /^[a-z0-9]{10}[0-9a-f]{4}$/i.test(s) ? { id: s.slice(0, 10), seal: s.slice(10).toLowerCase() } : { id: s, seal: null };
};

// Links are saved when a guest is created, so a saved link keeps the site address of that day.
// withBase swaps in the current address on the way out, so a renamed site or new domain shows everywhere.
export const withBase = (url, base) => {
  if (!url) return url;
  try { const u = new URL(url); return `${base}${u.pathname}${u.search}${u.hash}`; } catch { return url; }
};
export const withBaseRow = (row, base) => (row && row.url ? { ...row, url: withBase(row.url, base) } : row);

export const inviteUrl = (base, id, name, pax) => {
  const q = new URLSearchParams({ sta: encodeMax(pax), stb: name.replace(/ /g, '_'), stc: id + seal(id, pax) });
  return `${base}/?${q}`;
};

// Invitation lock, stored in the settings table:
//   invite_locked  '1' or '0' (unlocked until a password is set and the lock is turned on)
//   invite_pw      'salt$hash' (PBKDF2-SHA256, 20000 rounds); the gate in netlify/edge-functions/gate.js checks it the same way
export const PBKDF2_ROUNDS = 20000;
export const hashPassword = (password) => {
  const salt = randomBytes(16).toString('hex');
  return `${salt}$${pbkdf2Sync(String(password), salt, PBKDF2_ROUNDS, 32, 'sha256').toString('hex')}`;
};
//   gallery        JSON list of gallery photo entries, see netlify/lib/gallery.mjs
//   gallery_folder the Drive folder "Pull new photos" reads for new photos, see netlify/lib/folder.mjs
//   programme      JSON list of timetable items, see netlify/lib/programme.mjs
//   faq            JSON list of FAQ questions and answers, see netlify/lib/faq.mjs
//   rsvp_by        reply-by date shown above the RSVP form, 'YYYY-MM-DD' (RSVP_BY_DEFAULT until the couple set one)
export const RSVP_BY_DEFAULT = '2027-03-14';
export const readRsvpBy = (value) => {
  const v = String(value ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return RSVP_BY_DEFAULT;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : RSVP_BY_DEFAULT;
};
export const getSettings = async () => {
  const [{ rows }] = await db(["SELECT key, value FROM settings WHERE key IN ('invite_locked', 'invite_pw', 'gallery', 'gallery_folder', 'story', 'rsvp_by', 'programme', 'story_text', 'faq')"]);
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { folder: folderInfo(readFolder(m.gallery_folder)), locked: m.invite_locked === '1' && Boolean(m.invite_pw), has_password: Boolean(m.invite_pw), gallery: readGallery(m.gallery), story: readStory(m.story), rsvp_by: readRsvpBy(m.rsvp_by), programme: readProgramme(m.programme), story_text: readStoryText(m.story_text), faq: readFaq(m.faq) };
};
export const putSetting = (key, value) =>
  db(['INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, value]]);
