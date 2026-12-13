// Keeps the gallery in step with a linked Google Drive folder: photos added to the folder later are added to the
// end of the gallery, at most every REFRESH_MS. Nothing already in the gallery is moved, changed or removed.
// Without GOOGLE_API_KEY, or when Drive fails, the gallery stays as last saved (the error is shown on the dashboard).
import { db } from './db.mjs';
import { readGallery, readFolder, appendNew } from './gallery.mjs';
import { listFolder, DriveError } from './drive.mjs';

export const REFRESH_MS = 5 * 60 * 1000;
const apiKey = () => (Netlify.env.get('GOOGLE_API_KEY') || '').trim();
const errCode = (e) => (e instanceof DriveError ? e.code : 'drive');

const read = async () => {
  const [{ rows }] = await db(["SELECT key, value FROM settings WHERE key IN ('gallery', 'gallery_folder')"]);
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { raw: m.gallery_folder ?? null, folder: readFolder(m.gallery_folder), gallery: readGallery(m.gallery) };
};

// Link a folder (from readFolderLink): list it now, add its new photos, and keep checking it. Throws DriveError.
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

// Check the linked folder if the last check is older than REFRESH_MS (or force). Never throws.
// Only one caller wins the check: the stored value is swapped for one with a fresh time first (compare-and-set).
export const syncFolder = async ({ force = false } = {}) => {
  try {
    const { raw, folder } = await read();
    if (!folder) return null;
    const key = apiKey();
    if (!force && Date.now() - folder.at < REFRESH_MS) return null;
    const claimed = { ...folder, at: Date.now() };
    const [{ changes }] = await db(["UPDATE settings SET value = ? WHERE key = 'gallery_folder' AND value = ?", [JSON.stringify(claimed), raw]]);
    if (!changes) return null; // someone else is checking, or the folder changed meanwhile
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
    return { added: next.added.length };
  } catch (e) {
    console.error('folder sync', e);
    return null;
  }
};

