# The Atlas of Us

Mobile-first wedding e-invitation for Crystal & Ryan (17 July 2027, K'Seena House), in a Merlot, Olive, Ivory and Champagne palette.

The page opens on a spotlit movie ticket whose stub tears off by itself, then scrolls through:

1. Invitation: highlight photo and opening message
2. Our story: a golden line through a starry sky, with photos that slide over each chapter
3. The destination: date, venue, reception, dress code and a live countdown
4. The celebration: the programme
5. The memories: asymmetric photo gallery
6. Reservation form, which leads to a guest page (`#guest`) with a painted map, Google Maps link, parking, contact, dress code and a "Save invitation" button that builds a PDF keepsake with the guest's reply

It is a single `index.html` with no build step.

## Adding real photos

Put image files in `photos/` and list them in the `PHOTOS` object near the top of the script in `index.html`, for example `hero: 'photos/hero.jpg'`. Empty slots show the illustrated placeholders.

## Still placeholder

Story text and years, reception room, programme times, parking notes, the coordinator's name and number, and all photos. The RSVP is stored only in the guest's browser for now, so replies are not collected anywhere yet (Netlify Forms or a sheet can be wired in later).

## Deploy on Netlify

1. In Netlify, choose **Add new site → Import an existing project** and pick this GitHub repository.
2. Branch: `main`. Build command: leave empty. Publish directory: `.` (already set in `netlify.toml`).
3. Deploy. Every push to `main` redeploys automatically, and pull requests get preview links.
