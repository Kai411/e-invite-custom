// Dashboard: a shared Google Drive folder for the gallery (x-dashboard-key header required).
//   POST   /api/drive-folder { link }              list its photos: { name, files: [{ id, name }], truncated } (nothing saved)
//   POST   /api/drive-folder { link, sync: true }  link it: its new photos are added to the end of the gallery now; photos
//                                                  added to the folder later come in with { check: true }
//                                                  -> { name, found, added, truncated, settings }
//   POST   /api/drive-folder { check: true }       pull: read the linked folder now ("Pull new photos")
//                                                  -> { added, waiting, error, settings } (error 'checking': a check
//                                                  was already running; waiting: new photos that didn't fit)
//   DELETE /api/drive-folder                       unlink it; the gallery keeps every photo it has -> { settings }
// Errors (400/502): no_api_key, bad_folder_link (why), folder_not_found, not_folder, key_invalid, drive_api_off,
// key_restricted, busy, unreachable, drive, no_folder.
import { json, authorised, configured, getSettings } from '../lib/db.mjs';
import { readFolderLink, listFolder, DriveError } from '../lib/drive.mjs';
import { linkFolder, unlinkFolder, syncFolder } from '../lib/folder.mjs';

const fail = (e) => {
  if (e instanceof DriveError) {
    if (e.detail) console.error('drive', e.detail);
    return json({ error: e.code }, ['folder_not_found', 'not_folder'].includes(e.code) ? 400 : e.code === 'no_api_key' ? 500 : 502);
  }
  console.error(e);
  return json({ error: 'drive' }, 502);
};

export default async (req) => {
  if (!Netlify.env.get('DASHBOARD_PASSWORD')) return json({ error: 'not_configured' }, 500);
  if (!authorised(req)) return json({ error: 'unauthorized' }, 401);
  if (req.method === 'DELETE') {
    if (!configured()) return json({ error: 'not_configured' }, 500);
    try { await unlinkFolder(); return json({ settings: await getSettings() }); } catch (e) { console.error(e); return json({ error: 'database' }, 502); }
  }
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const b = await req.json().catch(() => ({}));
  if (b.check === true) {
    if (!configured()) return json({ error: 'not_configured' }, 500);
    const r = await syncFolder();
    const settings = await getSettings().catch(() => null);
    if (!settings?.folder) return json({ error: 'no_folder' }, 400);
    return json({ added: r?.added || 0, waiting: r?.waiting || 0, error: r?.error || null, settings });
  }
  const key = (Netlify.env.get('GOOGLE_API_KEY') || '').trim();
  if (!key) return json({ error: 'no_api_key' }, 500);
  const folder = readFolderLink(b.link);
  if (folder.why) return json({ error: 'bad_folder_link', why: folder.why }, 400);
  try {
    if (b.sync === true) {
      if (!configured()) return json({ error: 'not_configured' }, 500);
      const r = await linkFolder(folder);
      return json({ ...r, settings: await getSettings() });
    }
    return json(await listFolder(folder, key));
  } catch (e) {
    return fail(e);
  }
};

export const config = { path: '/api/drive-folder' };
