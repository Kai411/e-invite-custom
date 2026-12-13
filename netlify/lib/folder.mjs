// A Google Drive folder linked to the gallery: when the couple press "Pull new photos" on the dashboard, photos added
// to the folder since the last pull are added to the end of the gallery. There is no automatic check (kai asked).
// Nothing already in the gallery is moved, changed or removed.
// Without GOOGLE_API_KEY, or when Drive fails, the gallery stays as last saved (the error is shown on the dashboard).
import { db } from './db.mjs';
import { readGallery, readFolder, appendNew } from './gallery.mjs';
import { listFolder, DriveError } from './drive.mjs';

const apiKey = () => (Netlify.env.get('GOOGLE_API_KEY') || '').trim();
const errCode = (e) => (e instanceof DriveError ? e.code : 'drive');

const read = async () => {
  const [{ rows }] = await db(["SELECT key, value FROM settings WHERE key IN ('gallery', 'gallery_folder')"]);
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { raw: m.gallery_folder ?? null, folder: readFolder(m.gallery_folder), gallery: readGallery(m.gallery) };
};

// Link a folder (from readFolderLink): list it now and add its new photos. Throws DriveError.
export const linkFolder = async ({ id, resourceKey }) => {
  const key = apiKey();
  if (!key) throw new DriveError('no_api_key');
  const r = await listFolder({ id, resourceKey }, key);
  const { gallery, folder } = await read();
  const seen = folder && folder.id === id ? folder.seen : [];
  const next = appendNew(gallery, r.files, seen);
  await db(
    ['INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['gallery', JSON.stringify(next.list)]],
    ['INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      ['gallery_folder', JSON.stringify({ id, resourceKey, name: r.name, seen: next.seen, at: Date.now(), error: '' })]],
  );
  return { name: r.name, found: r.files.length, added: next.added.length, truncated: r.truncated };
};

export const unlinkFolder = () => db(["DELETE FROM settings WHERE key = 'gallery_folder'"]);

// Read the linked folder now and add its new photos. Never throws.
// Only one caller wins the check: the stored value is swapped for one with a fresh time first (compare-and-set);
// a caller that loses (another pull is running right now) gets { error: 'checking' }.
// -> null (nothing to do) | { error } | { added, waiting } (waiting: new photos left out because the gallery is full)
export const syncFolder = async () => {
  try {
    const { raw, folder } = await read();
    if (!folder) return null;
    const key = apiKey();
    const claimed = { ...folder, at: Date.now() };
    const [{ changes }] = await db(["UPDATE settings SET value = ? WHERE key = 'gallery_folder' AND value = ?", [JSON.stringify(claimed), raw]]);
    if (!changes) return { error: 'checking' }; // someone else is pulling, or the folder changed meanwhile
    const save = (f) => db(["UPDATE settings SET value = ? WHERE key = 'gallery_folder' AND value = ?", [JSON.stringify(f), JSON.stringify(claimed)]]);
    if (!key) { await save({ ...claimed, error: 'no_api_key' }); return { error: 'no_api_key' }; }
    let r;
    try { r = await listFolder(folder, key); } catch (e) {
      if (e?.detail) console.error('drive', e.detail);
      await save({ ...claimed, error: errCode(e) });
      return { error: errCode(e) };
    }
    // read the gallery again just before adding, so a dashboard save made meanwhile is kept
    const { gallery } = await read();
    const next = appendNew(gallery, r.files, folder.seen);
    const f = { ...claimed, name: r.name || folder.name, seen: next.seen, error: '' };
    if (next.added.length) {
      await db(
        ['INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', ['gallery', JSON.stringify(next.list)]],
        ["UPDATE settings SET value = ? WHERE key = 'gallery_folder' AND value = ?", [JSON.stringify(f), JSON.stringify(claimed)]],
      );
    } else await save(f);
    return { added: next.added.length, waiting: next.waiting };
  } catch (e) {
    console.error('folder sync', e);
    return null;
  }
};

