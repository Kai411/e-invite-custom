// Lists the photos in a Google Drive folder shared as "Anyone with the link", for the dashboard's "Sync with a Drive folder".
// Needs a Google API key with the Google Drive API enabled, in the Netlify environment variable GOOGLE_API_KEY.
// Restrict the key to the Drive API only (API restrictions), not to websites: Netlify calls Google from its servers,
// which send no website address, so a website-restricted key is refused.
const API = 'https://www.googleapis.com/drive/v3/files';
const ID = /^[A-Za-z0-9_-]{10,80}$/;
export const MAX_LISTED = 500;

// folder link (or bare id) -> { id, resourceKey } | { why }
export const readFolderLink = (raw) => {
  const t = String(raw ?? '').trim().replace(/^[<("'“‘\[]+|[>)"'”’;\]]+$/g, '');
  if (!t) return { why: 'empty' };
  if (/^[A-Za-z0-9_-]{20,80}$/.test(t)) return { id: t, resourceKey: '' };
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`); } catch { return { why: 'not_link' }; }
  const host = u.hostname.toLowerCase();
  if (host !== 'drive.google.com') return { why: 'not_drive' };
  if (/\/file\/(?:u\/\d+\/)?d\//.test(u.pathname)) return { why: 'file_link' };
  const id = u.pathname.match(/\/folders\/([A-Za-z0-9_-]+)/)?.[1] || u.searchParams.get('id') || '';
  if (!ID.test(id)) return { why: 'no_id' };
  return { id, resourceKey: (u.searchParams.get('resourcekey') || '').slice(0, 100) };
};

class DriveError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail; }
}

// Google's error answer -> one of our error codes
const explain = async (res) => {
  const body = await res.json().catch(() => ({}));
  const err = body.error || {};
  const reasons = (err.errors || []).map((e) => e.reason).concat((err.details || []).map((d) => d.reason)).filter(Boolean);
  const msg = String(err.message || '');
  if (res.status === 404 || reasons.includes('notFound')) return new DriveError('folder_not_found');
  if (reasons.includes('API_KEY_INVALID') || reasons.includes('keyInvalid') || /API key not valid/i.test(msg)) return new DriveError('key_invalid');
  if (reasons.includes('SERVICE_DISABLED') || reasons.includes('accessNotConfigured') || /has not been used|is disabled/i.test(msg)) return new DriveError('drive_api_off');
  if (reasons.some((r) => /^API_KEY_.*BLOCKED$/.test(r)) || /referer|blocked/i.test(msg)) return new DriveError('key_restricted');
  if (res.status === 429 || reasons.some((r) => /rateLimit|quota/i.test(r))) return new DriveError('busy');
  return new DriveError('drive', `${res.status} ${msg}`.slice(0, 200));
};

const call = async (path, params, key, resourceHeader) => {
  const q = new URLSearchParams({ ...params, key, supportsAllDrives: 'true' });
  let res;
  try {
    res = await fetch(`${API}${path}?${q}`, {
      headers: { accept: 'application/json', ...(resourceHeader ? { 'x-goog-drive-resource-keys': resourceHeader } : {}) },
      signal: AbortSignal.timeout(9000),
    });
  } catch {
    throw new DriveError('unreachable');
  }
  if (!res.ok) throw await explain(res);
  return res.json();
};

// -> { name, files: [{ id, name }...], truncated } in Drive's own name order; throws DriveError
export const listFolder = async ({ id, resourceKey }, key) => {
  const rk = resourceKey ? `${id}/${resourceKey}` : '';
  // A folder that isn't shared answers 404 here; listing its contents would just come back empty.
  const folder = await call(`/${encodeURIComponent(id)}`, { fields: 'id,name,mimeType' }, key, rk);
  if (folder.mimeType !== 'application/vnd.google-apps.folder') throw new DriveError('not_folder');
  const files = [];
  let pageToken = '';
  do {
    const page = await call('', {
      q: `'${id}' in parents and trashed = false and mimeType contains 'image/'`,
      fields: 'nextPageToken,files(id,name,mimeType)',
      orderBy: 'name_natural',
      pageSize: '200',
      includeItemsFromAllDrives: 'true',
      ...(pageToken ? { pageToken } : {}),
    }, key, rk);
    for (const f of page.files || []) if (/^[A-Za-z0-9_-]{20,80}$/.test(f.id || '')) files.push({ id: f.id, name: String(f.name || '').slice(0, 120) });
    pageToken = page.nextPageToken || '';
  } while (pageToken && files.length < MAX_LISTED);
  return { name: String(folder.name || '').slice(0, 120), files: files.slice(0, MAX_LISTED), truncated: Boolean(pageToken) || files.length > MAX_LISTED };
};

export { DriveError };
