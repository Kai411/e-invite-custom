// Gallery links: what the couple paste into the dashboard, turned into stored entries.
//   'drive:<fileId>'  a Google Drive photo shared as "Anyone with the link"; the invitation loads it through /api/photo
//   'https://...'     any other public image address, loaded straight by the guest's browser
// Links can be separated by new lines, spaces or commas. The order is the order on the invitation.
export const MAX_PHOTOS = 40;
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
    if (/\/folders\//.test(u.pathname)) return { why: 'that’s a folder link. Paste each photo’s own link instead' };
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
