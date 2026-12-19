# A Journey in Bloom

Mobile-first wedding e-invitation for Ryan & Crystal (17 July 2027, K'Seena House): "A Journey in Bloom, Rooted in Love, Guided by Grace". A daylight garden in the Merlot, Olive, Ivory and Champagne palette, with soft rays of sunlight and hand-drawn patch flowers.

The page opens on a painted garden gate wrapped in flowering vines. After a moment the doors swing open onto a layered garden scene and the welcome line, then the page scrolls through:

1. Invitation: highlight photo and opening message
2. Our story: three stages (The First Seed, Growing Together, The Next Chapter) along a path through drifting petals, with photos that slide over each one
3. Where the journey blooms: date, venue, reception, dress code and a live countdown
4. The celebration: the programme
5. The memories: asymmetric photo gallery
6. Save your place along the path: the RSVP asks for a name, a contact number and how many are attending (up to the max on the personal link), and leads to a guest page (`#guest`) with a painted map, Google Maps link, parking, contact, dress code and, for guests who are attending, a "Save invitation" button that builds a PDF keepsake with the guest's reply

It is a single `index.html` with no build step.

## Adding real photos

**The gallery (The memories)** is set from the dashboard, from Google Drive, with no code change: see "Gallery photos" below. Until a list is saved there, the gallery shows illustrated placeholders.

**The story photos** (one per Our Story stage) are set from the dashboard too: see "Timeline photos" below. A stage without one shows its illustration.

**The invitation photo** is a file in `photos/` listed in the `PHOTOS` object near the top of the script in `index.html` (`hero: 'photos/hero.webp'`, WebP about 720 px wide, keeps the page light). `PHOTOS.story0` to `story2` can still hold a fixed photo for a stage; a photo saved in the dashboard replaces it. The page waits on a short loader until the listed photos and the first few gallery photos have downloaded.

## Personal links

Make each guest's link on the dashboard (`/dashboard/`, see below). A link carries three values:

- `sta`: the most guests this invitation admits (1 to 20), written as a 4-digit hex code such as `5ecb` for 4 guests. The code includes a check, so an edited code falls back to 1 guest. The form offers 1 up to this number, and the server caps each reply at the number saved for that guest, so editing the link can never raise it.
- `stb`: the guest's name, with underscores for spaces. It is shown exactly as typed ("Kai and Family" stays "Kai and Family"), on the loading screen ("Dear Kai and Family"), in the greeting ("Hi Kai and Family! We're inviting you…"), on the plaque across the gate and in the RSVP tag ("Reserved for Kai and Family, up to 4 seats"). An all-lowercase name is capitalised.
- `stc`: the guest's record in the guest list (10 characters) plus a 4-character seal made from that record and the max guests. If `sta` and the seal disagree, or `sta` is removed, the invitation treats the link as edited: it shows 1 guest, then loads the saved number from the guest list. Older links without the seal still work.

Example: `https://ryan-crystal-invitation.netlify.app/?sta=5ecb&stb=Kai_and_Family&stc=4frcqmwn4e0a82`

The plain link with no values opens the invitation but has no RSVP form: it asks guests to use their personal link, and `/api/rsvp` refuses replies without a known personal code (403 `personal_link_required`, 404 `unknown_link`).

## Dashboard and guest list (Turso)

`/dashboard/` is password protected and has four parts:

- **Create guest**: type a guest name and max pax and press Create guest. The guest is saved to the list as **No response** with their personal link. "Create many guests" takes one guest per line (`Kai and Family, 4`) and creates them all at once, with Copy all and CSV.
- **Invitation lock**: set the invitation password and lock or unlock the invitation at any time. It starts unlocked. When locked, guests opening their personal link go straight in (and their device is remembered); anyone using the plain link sees a password page. Saving a new password asks everyone to enter it again. Changes apply within 15 seconds. The password is stored hashed (PBKDF2), never as text.
- **Photos** tab: Timeline photos first, then Gallery photos (both below).
- **Gallery photos**: a form-like editor that shows "The memories" in the invitation's own layout, with a **+** box for each free place. Press a **+** to open a popup, paste the photo's Google Drive link and the preview appears at once (several links can be pasted together); Save photo adds it. Press a photo to open it large, with **Delete photo** (asks twice), Move earlier/later and Open in Drive. Drag a photo onto another to swap them (on a phone, hold a photo for a moment, then drag). Every change saves the whole list straight away (up to 60 photos); if saving fails the gallery goes back to what is saved. Upload the photos to Drive and set the folder (or each photo) to "Anyone with the link" first. Links in the usual forms are understood (`/file/d/<id>/view`, `open?id=`, or a bare file id); a folder link pasted there points to the folder sync instead. A photo that can't be opened shows "Can't open" and is left out of the invitation. Other public `https://` image addresses work too. Changes reach the invitation within about a minute.
- **Link a Drive folder** (under the gallery): paste a folder link shared with "Anyone with the link" and press Find photos. The dashboard lists the folder's photos (name order, not sub-folders) and previews the new ones; **Add photos and link folder** adds them after the others and links the folder (`settings.gallery_folder`). There is no automatic check: after adding photos to the folder, press **Pull new photos** (next to the photo count under the gallery). It reads the folder at once and adds only photos it has never seen to the end, then says "3 new photos added", "Already up to date" or what went wrong (no `GOOGLE_API_KEY`, no folder linked, Drive refused). Nothing already in the gallery is moved or removed: the order set in the dashboard stays, a folder photo deleted in the dashboard stays deleted, and a photo removed from Drive simply stops showing. Over the 60-photo limit, new photos wait until there is room. The box shows the folder, when it was last pulled and any Drive problem, with **Open folder** and **Unlink folder** (the gallery keeps every photo it has). If Drive or the key fails, the gallery keeps its saved list. Needs the `GOOGLE_API_KEY` environment variable: see "Google API key for folder sync" below.
- **Timeline photos**: one labelled card per Our Story stage (The First Seed, Growing Together, The Next Chapter), two per row, each with a **+** box. It uses the same paste-link popup with instant preview, the same large view with **Delete photo**, Move earlier/later (to the stage before or after) and Open in Drive, and drag a photo onto another stage to swap them (onto an empty stage to move it). One photo per stage; saved in the `settings` key `story` and served with the gallery list from `/api/gallery`. A photo that can't be opened falls back to the stage's illustration. If a stage is added to the invitation, add it to `STAGES` in `dashboard/index.html` and raise `STORY_SLOTS` in `netlify/lib/gallery.mjs`.
- **Replies**: totals (pax invited, attending, not attending, rejected, no response with seats allocated), filters, and each guest's status, pax, name, contact number and link, with a CSV download. An attending reply arrives with the number of guests from the form; if it changes, edit it in the Attending column and press Save.
- **Attendance list** (its own tab): only guests who replied Attending, without links. A venue seating plan with the 20 round tables (10 seats each), bridal table, buffet line and registration table, preset from the venue's floor plan. Press a table to see who sits there, add attending invitations that still fit, or remove them; the table number shows in the list. Press **Move tables** to drag tables and blocks (mouse or touch); they snap to the grid and the layout saves on drop (`settings` key `venue`, **Reset layout** goes back to the preset). Each guest row has Arrived, Angpao side (Ryan or Crystal) and Solemnisation seats: how many of that RSVP's pax get a seat, from None up to its pax (80 seats in total, checked on the server; RSVPs ticked before this became "all pax"). The stats at the top (attending, seated, arrived, angpao per side, solemnisation seats x/80) filter the list when pressed and ring those guests' tables on the plan. Download CSV gives the list shown with table number, solemnisation seats, and empty ☐ boxes for Arrived and Angpao, for ticking on paper. Pax counts use the confirmed number, or the invitation's max until confirmed. API: `/api/attendance` (netlify/functions/attendance.mjs).
- **Check-in passes**: an attending reply gets a random 8-character check-in code (`submissions.checkin`, separate from the personal link). The guest page and the saved PDF show it as a QR (`RC-ABCD-EFGH`) with the code under it. On the day, **Check in** at the top of the Attendance list scans it with the phone or laptop camera (BarcodeDetector, or jsQR from `assets/jsqr.min.js` where the browser has none) or takes the code typed in, and shows the guest (`POST /api/attendance { checkin, lookup: true }`, which marks nothing): guest, pax, table number, solemnisation (yes/no from the seats set in the Attendance list) and angpao side. Only the **Mark attendance** button marks them arrived (`PATCH { id, attended: true }`), with Undo; a guest already marked shows as **Already checked in**.
- **Angpao side**: set per guest in Create guest (Ryan or Crystal, one choice for a whole batch in Create many guests), stored in `submissions.angpao`; change it later in the Side column of Replies (`PATCH /api/invites { id, side }`). The Attendance list only shows it. The QR is drawn by `assets/qrcode.min.js`, loaded only on the guest page.
- **One reply per personal link**: once a personal link has replied, the invitation shows "Your reply is in" with a link to the guest page instead of the form, and `/api/rsvp` answers a repeat send with 409 `already_replied`. **Reopen reply** in the Replies table lets the guest reply again (same check-in code).
- **Keepsake PDF**: drawn in the browser with jsPDF in the invitation's own fonts (TTF copies of Marcellus and EB Garamond, Latin subset, in `assets/fonts/pdf`, fetched only when a guest saves) and the page's doodle flowers.

Data lives in Turso: the `submissions` table and a small `settings` table for the lock and the gallery list (see `db/schema.sql`). The browser never talks to Turso: the dashboard calls `/api/invites` and `/api/settings` (password required), the RSVP form calls `/api/rsvp`, and the lock is enforced by the edge function in `netlify/edge-functions/gate.js`, which also guards the photos.

**Full gallery page** (`gallery.html`, also at `/gallery`): the invitation's gallery shows the first 8 photos and a **View all photos** button that opens this page with every photo (it keeps the guest's personal link). Its **Play slideshow** loops through the photos with doodle flowers floating past and music from YouTube (`SONG` near the top of its script holds the video id). The music starts from the guest's tap, as browsers require; there is a mute button (remembered on that phone), and closing the slideshow, switching apps or leaving the page pauses it. If YouTube is blocked or the video can't be embedded, the slideshow plays silently and the mute button hides. Tapping one photo opens it in the same viewer, paused and without music. The page copies its fonts, colours and doodle flowers from `index.html`, so change those in both. It is behind the same password gate as the invitation.

Gallery photos reach guests through `/api/gallery` (the saved list) and `/api/photo` (a small function that fetches the Drive photo from Google, resized, and hands it on). Guests' phones never talk to Google, and Netlify's CDN keeps each photo for about six hours, so a photo swapped in Drive can take that long to change. Both are behind the same password gate as the page while the invitation is locked. No extra setup or keys are needed for single photo links.

### Google API key for folder sync

"Link a Drive folder" and "Pull new photos" ask Google which photos are in the folder, through `/api/drive-folder` (Netlify Functions; the key never reaches the browser). It needs a free Google API key:

1. Open https://console.cloud.google.com, sign in, and create a project (any name).
2. APIs & Services → Library → search "Google Drive API" → Enable.
3. APIs & Services → Credentials → Create credentials → API key.
4. Edit the key: Application restrictions **None** (Netlify calls Google from its servers, so a website restriction blocks it); API restrictions **Restrict key** → tick only **Google Drive API** → Save.
5. In Netlify, Site configuration → Environment variables, add `GOOGLE_API_KEY` with the key, then redeploy.

The key can only read files that are already shared with "Anyone with the link".

Setup, once:

1. Install the Turso CLI and sign in: `turso auth login`.
2. Create the database: `turso db create atlas-of-us` (any name works).
3. Get its URL: `turso db show atlas-of-us --url` (starts with `libsql://`).
4. Create a token: `turso db tokens create atlas-of-us`.
5. In Netlify, Site configuration → Environment variables, add:
   - `TURSO_DATABASE_URL`: the URL from step 3
   - `TURSO_AUTH_TOKEN`: the token from step 4
   - `DASHBOARD_PASSWORD`: a password for the dashboard, shared only with the couple
   - `INVITE_BASE_URL` (optional): `https://ryan-crystal-invitation.netlify.app`, so links made from a preview still point at the live site. If you rename the site or add a domain, update or delete this, since it wins over the address the dashboard runs on. Saved links follow the new address automatically.
6. Redeploy.

The tables are created automatically on the first dashboard or RSVP call, and columns added later (such as the contact number) are added to existing tables. To create it by hand instead: `turso db shell atlas-of-us < db/schema.sql`.

## Performance

Measured with Lighthouse 12 (mobile and desktop presets) and a scripted scroll through every section in Chromium with mobile emulation and CPU throttling. Before this work: Lighthouse mobile 87, desktop 97, and at 4x slower CPU scrolling ran at about 15 fps.

What keeps it fast:

- Decorative animations (petals, light rays, motes, nodding doodles, the garden crowd and bunting) only run while their section is on screen. Off screen they stop, so the browser keeps no layers for them.
- Sections far from the screen (`#destination` down to the footer, and the garden finale) use `content-visibility: auto`, so the browser skips their style, layout and paint until they come near.
- The growing plant is built from small separate layers (seed halves, stem, leaves, bud, bloom) that only scale, slide and fade, so nothing is repainted while it grows. Where the browser supports scroll-linked CSS animations (Chrome, Edge, Safari 26+), the growth is generated from the same curves as a `view-timeline` animation, so the browser moves it without running any script. Older browsers, and visitors with reduced motion, get the same values from the scroll handler.
- The story's drifting light specks and petals are plain elements moved by CSS (translate, rotate, scale, opacity), so they run on the GPU and cost nothing while idle.
- Scrolling only updates the dawn while the finale is on screen, and only writes what changed.
- Calm mode for slower phones: if scrolling runs below about 40 fps for a stretch (or the phone has very little memory or Data Saver on), the decoration stays still and the petals and motes are hidden. The artwork is the same. `?lite=1` or `?lite=0` forces it on or off for testing.
- Fonts are served from `assets/fonts` (SIL Open Font License, licence files alongside), with the two first-screen fonts preloaded, so there is no extra connection before the first paint.

## Still placeholder

Story text and years, reception room, programme times, parking notes, the coordinator's name and number, and every photo except the invitation photo (the gallery is filled from the dashboard). Each RSVP is saved to the guest list and also kept in the guest's browser so their details page still works offline.

## Deploy on Netlify

1. In Netlify, choose **Add new site → Import an existing project** and pick this GitHub repository.
2. Branch: `main`. Build command: leave empty. Publish directory: `.` (already set in `netlify.toml`).
3. Deploy. Every push to `main` redeploys automatically, and pull requests get preview links.
