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

Add these to the invitation link to personalise it for each guest:

- `sta`: the most guests this invitation admits, from 1 to 20. It sets the choices in the RSVP form and the "Admit" line on the ticket. Without it, guests can pick up to 5.
- `stb`: the guest's name, with underscores for spaces. It becomes the greeting in the invitation ("Hi Kai and Family! We're inviting you…") and "Reserved for…" on the ticket stub.

Example: `https://crystal-ryan-invitation.netlify.app/?sta=4&stb=kai_and_family`

## Still placeholder

Story text and years, reception room, programme times, parking notes, the coordinator's name and number, and every photo except the invitation photo. The RSVP is stored only in the guest's browser for now, so replies are not collected anywhere yet (Netlify Forms or a sheet can be wired in later).

## Deploy on Netlify

1. In Netlify, choose **Add new site → Import an existing project** and pick this GitHub repository.
2. Branch: `main`. Build command: leave empty. Publish directory: `.` (already set in `netlify.toml`).
3. Deploy. Every push to `main` redeploys automatically, and pull requests get preview links.
