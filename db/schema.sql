-- Guest list and replies for The Atlas of Us.
-- The Netlify Functions (netlify/lib/db.mjs, keep in step) create this table on their first run, so running this file by hand is optional:
--   turso db shell <database-name> < db/schema.sql
CREATE TABLE IF NOT EXISTS submissions (
  id           TEXT PRIMARY KEY,                 -- random code, sent in the guest's link as ?stc=
  guest_name   TEXT NOT NULL,                    -- greeting name, exactly as typed on the dashboard
  max_pax      INTEGER NOT NULL CHECK (max_pax BETWEEN 1 AND 20),
  url          TEXT,                             -- the guest's personal link (empty for replies from the plain link)
  status       TEXT NOT NULL DEFAULT 'No Response'
               CHECK (status IN ('No Response', 'Attending', 'Not Attending')),
  pax          INTEGER,                          -- guests coming, including the guest
  name         TEXT,                             -- name typed in the RSVP form
  email        TEXT,
  phone        TEXT,                             -- contact number, asked of guests who attend
  suggestion   TEXT,
  family       INTEGER NOT NULL DEFAULT 0,       -- 1 = family member (sees family-only programme items)
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  responded_at TEXT
);
CREATE INDEX IF NOT EXISTS submissions_status ON submissions (status);

-- Set from the dashboard: invite_locked ('1'/'0'), invite_pw ('salt$hash', never the password itself) and
-- gallery (a JSON list of 'drive:<fileId>' / 'https://...' entries for The memories).
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

-- Databases created before the contact number / family flag were added:
--   ALTER TABLE submissions ADD COLUMN phone TEXT;
--   ALTER TABLE submissions ADD COLUMN family INTEGER NOT NULL DEFAULT 0;
-- (the functions run these themselves and ignore them if the column is already there)
