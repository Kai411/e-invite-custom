# The Atlas of Us

Mobile-first wedding e-invitation for Ryan & Crystal (17 July 2027, K'Seena House), in a Merlot, Olive, Ivory and Champagne palette.

The page opens on a spotlit movie ticket whose stub tears off by itself, then scrolls through:

1. Invitation: highlight photo and opening message
2. Our story: a golden line through a starry sky, with photos that slide over each chapter
3. The destination: date, venue, reception, dress code and a live countdown
4. The celebration: the programme
5. The memories: asymmetric photo gallery
6. Reservation form, which leads to a guest page (`#guest`) with a painted map, Google Maps link, parking, contact, dress code and a "Save invitation" button that builds a PDF keepsake with the guest's reply

It is a single `index.html` with no build step.

## Adding real photos

Put image files in `photos/` and list them in the `PHOTOS` object near the top of the script in `index.html`, for example `hero: 'photos/hero.jpg'`. Empty slots show the illustrated placeholders, each labelled with its slot name: Story 1 to 5 are `story0` to `story4`, and Gallery 1 to 8 are `gallery[0]` to `gallery[7]`. The page waits on a short loader until every listed photo has downloaded.

## Personal links

Make each guest's link on the dashboard (`/dashboard/`, see below). A link carries three values:

- `sta`: the most guests this invitation admits (1 to 20), written as a 4-digit hex code such as `5ecb` for 4 guests. The code includes a check, so a guest who edits it gets a form for 1 guest instead of more. The server also caps each reply at the number saved for that guest, so editing the link can never raise it.
- `stb`: the guest's name, with underscores for spaces. It is shown exactly as typed ("Kai and Family" stays "Kai and Family"), in the greeting ("Hi Kai and Family! We're inviting you…") and as "Reserved for…" on the ticket stub. An all-lowercase name is capitalised.
- `stc`: the guest's record in the guest list (10 characters) plus a 4-character seal made from that record and the max guests. If `sta` and the seal disagree, or `sta` is removed, the invitation treats the link as edited: it shows 1 guest, then loads the saved number from the guest list. Older links without the seal still work.

Example: `https://ryan-crystal-invitation.netlify.app/?sta=5ecb&stb=Kai_and_Family&stc=4frcqmwn4e0a82`

The plain link with no values still works: guests pick up to 5, and their reply is added to the list as a new row.

## Dashboard and guest list (Turso)

`/dashboard/` is password protected and has three parts:

- **Create guest**: type a guest name and max pax and press Create guest. The guest is saved to the list as **No response** with their personal link. "Create many guests" takes one guest per line (`Kai and Family, 4`) and creates them all at once, with Copy all and CSV.
- **Invitation lock**: set the invitation password and lock or unlock the invitation at any time. It starts unlocked. When locked, guests opening their personal link go straight in (and their device is remembered); anyone using the plain link sees a password page. Saving a new password asks everyone to enter it again. Changes apply within 15 seconds. The password is stored hashed (PBKDF2), never as text.
- **Replies**: totals (pax invited, attending, not attending, rejected, no response with seats allocated), filters, and each guest's status, pax, name, email, contact number, suggestion and link, with a CSV download.

Data lives in Turso: the `submissions` table and a small `settings` table for the lock (see `db/schema.sql`). The browser never talks to Turso: the dashboard calls `/api/invites` and `/api/settings` (password required), the RSVP form calls `/api/rsvp`, and the lock is enforced by the edge function in `netlify/edge-functions/gate.js`, which also guards the photos.

Setup, once:

1. Install the Turso CLI and sign in: `turso auth login`.
2. Create the database: `turso db create atlas-of-us` (any name works).
3. Get its URL: `turso db show atlas-of-us --url` (starts with `libsql://`).
4. Create a token: `turso db tokens create atlas-of-us`.
5. In Netlify, Site configuration → Environment variables, add:
   - `TURSO_DATABASE_URL`: the URL from step 3
   - `TURSO_AUTH_TOKEN`: the token from step 4
   - `DASHBOARD_PASSWORD`: a password for the dashboard, shared only with the couple
   - `INVITE_BASE_URL` (optional): `https://ryan-crystal-invitation.netlify.app`, so links made from a preview still point at the live site
6. Redeploy.

The tables are created automatically on the first dashboard or RSVP call, and columns added later (such as the contact number) are added to existing tables. To create it by hand instead: `turso db shell atlas-of-us < db/schema.sql`.

## Still placeholder

Story text and years, reception room, programme times, parking notes, the coordinator's name and number, and every photo except the invitation photo. Each RSVP is saved to the guest list and also kept in the guest's browser so their details page still works offline.

## Deploy on Netlify

1. In Netlify, choose **Add new site → Import an existing project** and pick this GitHub repository.
2. Branch: `main`. Build command: leave empty. Publish directory: `.` (already set in `netlify.toml`).
3. Deploy. Every push to `main` redeploys automatically, and pull requests get preview links.
