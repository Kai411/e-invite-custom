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
  attended     INTEGER,                          -- 1 once marked as arrived on the day (Attendance List)
  angpao       TEXT,                             -- 'Ryan' or 'Crystal': whose side received the angpao
  ceremony     INTEGER,                          -- old yes/no solemnisation tick, converted to ceremony_pax and cleared
  ceremony_pax INTEGER,                          -- solemnisation seats for this RSVP, 0 to its pax (80 pax max in total)
  table_no     INTEGER,                          -- reception table, 1 to 20 (10 seats each)
  checkin      TEXT,                             -- check-in pass code (8 characters), the QR on the guest page and PDF
  message      TEXT,                             -- note for the couple from a guest who declined (message board)
  message_at   TEXT,                             -- when that note was last sent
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
-- and before the Attendance List:
--   ALTER TABLE submissions ADD COLUMN attended INTEGER;
--   ALTER TABLE submissions ADD COLUMN angpao TEXT;
--   ALTER TABLE submissions ADD COLUMN ceremony INTEGER;
--   ALTER TABLE submissions ADD COLUMN table_no INTEGER;
--   ALTER TABLE submissions ADD COLUMN ceremony_pax INTEGER;
-- and before the check-in QR:
--   ALTER TABLE submissions ADD COLUMN checkin TEXT;
--   CREATE UNIQUE INDEX IF NOT EXISTS submissions_checkin ON submissions (checkin);
-- The seating plan's layout is the settings key 'venue' (see netlify/lib/venue.mjs).
-- (the functions run these themselves and ignore them if the column is already there)
