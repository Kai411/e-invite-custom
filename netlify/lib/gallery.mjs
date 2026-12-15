// Gallery links: what the couple paste into the dashboard, turned into stored entries.
//   'drive:<fileId>'  a Google Drive photo shared as "Anyone with the link"; the invitation loads it through /api/photo
//   'https://...'     any other public image address, loaded straight by the guest's browser
// Links can be separated by new lines, spaces or commas. The order is the order on the invitation.
export const MAX_PHOTOS = 60;
const ID = /^[A-Za-z0-9_-]{20,80}$/;
export const isDriveId = (v) => ID.test(String(v ?? ''));

const one = (raw) => {
  const t = raw.replace(/^[<("'“‘\[]+|[>)"'”’;\]]+$/g, '');
  if (!t) return { skip: true };
  if (ID.test(t)) return { entry: `drive:${t}` };
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`); } catch { return { why: 'that isn’t a link' }; }
  if (u.protocol !== 'https:') return { why: 'links need to start with https://' };
  const host = u.hostname.toLowerCase();
  if (!host.includes('.')) return { why: 'that isn’t a link' };
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    if (/\/folders\//.test(u.pathname)) return { why: 'that’s a folder link. Use “Sync with a Drive folder” under the gallery' };
    if (host === 'docs.google.com') return { why: 'that’s a Google Docs, Sheets or Slides link, not a photo' };
    const id = u.pathname.match(/\/file\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)/)?.[1] || u.searchParams.get('id');
    return ID.test(id || '') ? { entry: `drive:${id}` } : { why: 'I couldn’t find a file in that Drive link' };
  }
  if (/^lh\d\.googleusercontent\.com$/.test(host)) {
    const id = u.pathname.match(/^\/d\/([A-Za-z0-9_-]+)/)?.[1];
    if (ID.test(id || '')) return { entry: `drive:${id}` };
  }
  return u.href.length <= 1000 ? { entry: u.href } : { why: 'that link is too long' };
};

// -> { photos: [entry...], bad: [{ text, why }...] }; the same photo twice is kept once
export const parseGallery = (input) => {
  const tokens = (Array.isArray(input) ? input.join('\n') : String(input ?? '')).split(/[\s,]+/).filter(Boolean);
  const photos = [], bad = [];
  for (const raw of tokens) {
    const r = one(raw);
    if (r.skip) continue;
    if (r.entry) { if (!photos.includes(r.entry)) photos.push(r.entry); }
    else bad.push({ text: raw.length > 60 ? `${raw.slice(0, 57)}...` : raw, why: r.why });
  }
  return { photos, bad };
};

// stored value -> entries (ignores anything that doesn't look like an entry)
export const readGallery = (value) => {
  try {
    const list = JSON.parse(value || '[]');
    return Array.isArray(list)
      ? list.filter((e) => typeof e === 'string' && (/^drive:[A-Za-z0-9_-]{20,80}$/.test(e) || /^https:\/\/\S+$/.test(e))).slice(0, MAX_PHOTOS)
      : [];
  } catch {
    return [];
  }
};

// Timeline (Our Story) photos: one place per story stage, in stage order; an empty place keeps the illustration.
//   stored as a JSON array of STORY_SLOTS items, each an entry or ''
export const STORY_SLOTS = 4;
const ENTRY = (e) => typeof e === 'string' && (/^drive:[A-Za-z0-9_-]{20,80}$/.test(e) || /^https:\/\/\S+$/.test(e));

// array of links (or '' / null for an empty place) -> { story: [entry|''...], bad: [{ text, why, place }...] }
export const parseStory = (input) => {
  const list = Array.isArray(input) ? input : [];
  const story = [], bad = [];
  for (let i = 0; i < STORY_SLOTS; i++) {
    const raw = String(list[i] ?? '').trim();
    if (!raw) { story.push(''); continue; }
    if (/^drive:/.test(raw) && ENTRY(raw)) { story.push(raw); continue; } // a saved entry sent back as it is
    const r = one(raw);
    if (r.entry) story.push(r.entry);
    else if (r.skip) story.push('');
    else bad.push({ text: raw.length > 60 ? `${raw.slice(0, 57)}...` : raw, why: r.why, place: i + 1 });
  }
  return { story, bad };
};

// stored value -> STORY_SLOTS places, each an entry or ''
export const readStory = (value) => {
  let list = [];
  try { list = JSON.parse(value || '[]'); } catch { /* keep empty */ }
  if (!Array.isArray(list)) list = [];
  // saved before "A Sweet Beginning" became stage 2: keep each photo with its own stage
  if (list.length === 3) list = [list[0], '', list[1], list[2]];
  return Array.from({ length: STORY_SLOTS }, (_, i) => (ENTRY(list[i]) ? list[i] : ''));
};

// Synced Drive folder (settings key `gallery_folder`), see netlify/lib/folder.mjs:
//   { id, resourceKey, name, seen: [fileId...], at: ms of the last check, error: '' | code }
// seen = every photo the gallery already took from the folder. Only photos not in seen are ever added, at the end,
// so the couple's order, and any folder photo they deleted from the gallery, stay as they are.
export const MAX_SEEN = 2000;
export const readFolder = (value) => {
  let f;
  try { f = JSON.parse(value || 'null'); } catch { return null; }
  if (!f || typeof f !== 'object' || !/^[A-Za-z0-9_-]{10,80}$/.test(f.id || '')) return null;
  return {
    id: f.id,
    resourceKey: typeof f.resourceKey === 'string' ? f.resourceKey.slice(0, 100) : '',
    name: typeof f.name === 'string' ? f.name.slice(0, 120) : '',
    seen: Array.isArray(f.seen) ? f.seen.filter((s) => ID.test(s)).slice(-MAX_SEEN) : [],
    at: Number(f.at) || 0,
    error: typeof f.error === 'string' ? f.error.slice(0, 40) : '',
  };
};
// what the dashboard is told about the folder (no key, nothing secret)
export const folderInfo = (f) =>
  f ? {
    name: f.name,
    link: `https://drive.google.com/drive/folders/${f.id}${f.resourceKey ? `?resourcekey=${encodeURIComponent(f.resourceKey)}` : ''}`,
    checked_at: f.at ? new Date(f.at).toISOString() : null,
    error: f.error || null,
  } : null;
// gallery list + the folder's photos -> { list, seen, added, waiting }: photos not seen before go after the others, in the
// folder's name order, while there is room; a photo left out for lack of room isn't marked seen, so it comes in later
export const appendNew = (list, files, seen) => {
  const out = list.slice(), had = new Set(seen), now = [...seen], added = [];
  let waiting = 0;
  for (const { id } of files) {
    if (had.has(id)) continue;
    const e = `drive:${id}`;
    if (out.includes(e)) { had.add(id); now.push(id); continue; }
    if (out.length >= MAX_PHOTOS) { waiting++; continue; }
    out.push(e); added.push(e); had.add(id); now.push(id);
  }
  return { list: out, seen: now.slice(-MAX_SEEN), added, waiting };
};
