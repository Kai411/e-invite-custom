// Dashboard API for the invitation lock (password required in the x-dashboard-key header).
//   GET  /api/settings                          { locked, has_password }
//   POST /api/settings { password?, locked? }   set a new invitation password and/or lock or unlock
// A new password gets a new salt, so everyone who opened the invitation with the old one is asked again.
import { json, configured, authorised, getSettings, putSetting, hashPassword } from '../lib/db.mjs';

export default async (req) => {
  if (!Netlify.env.get('DASHBOARD_PASSWORD') || !configured()) return json({ error: 'not_configured' }, 500);
  if (!authorised(req)) return json({ error: 'unauthorized' }, 401);
  try {
    if (req.method === 'GET') return json(await getSettings());
    if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const b = await req.json().catch(() => ({}));
    if (typeof b.password === 'string') {
      const pw = b.password.trim();
      if (pw.length < 4 || pw.length > 64) return json({ error: 'password_length' }, 400);
      await putSetting('invite_pw', hashPassword(pw));
    }
    if (typeof b.locked === 'boolean') {
      if (b.locked && !(await getSettings()).has_password) return json({ error: 'no_password' }, 400);
      await putSetting('invite_locked', b.locked ? '1' : '0');
    }
    return json(await getSettings());
  } catch (e) {
    console.error(e);
    return json({ error: 'database' }, 502);
  }
};

export const config = { path: '/api/settings' };
