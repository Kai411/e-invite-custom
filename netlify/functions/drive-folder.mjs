// Dashboard: the photos in a shared Google Drive folder, for "Import from folder" (x-dashboard-key header required).
//   POST /api/drive-folder { link }   { name, files: [{ id, name }], truncated }
// Errors (400/502): no_api_key, bad_folder_link (why), folder_not_found, not_folder, key_invalid, drive_api_off,
// key_restricted, busy, unreachable, drive. Nothing is saved here: the dashboard adds the photos through /api/settings.
import { json, authorised } from '../lib/db.mjs';
import { readFolderLink, listFolder, DriveError } from '../lib/drive.mjs';

export default async (req) => {
  if (!Netlify.env.get('DASHBOARD_PASSWORD')) return json({ error: 'not_configured' }, 500);
  if (!authorised(req)) return json({ error: 'unauthorized' }, 401);
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const key = (Netlify.env.get('GOOGLE_API_KEY') || '').trim();
  if (!key) return json({ error: 'no_api_key' }, 500);
  const b = await req.json().catch(() => ({}));
  const folder = readFolderLink(b.link);
  if (folder.why) return json({ error: 'bad_folder_link', why: folder.why }, 400);
  try {
    return json(await listFolder(folder, key));
  } catch (e) {
    if (e instanceof DriveError) {
      if (e.detail) console.error('drive', e.detail);
      return json({ error: e.code }, ['folder_not_found', 'not_folder'].includes(e.code) ? 400 : 502);
    }
    console.error(e);
    return json({ error: 'drive' }, 502);
  }
};

export const config = { path: '/api/drive-folder' };
