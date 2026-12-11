// The celebration programme (timetable) shown in "The celebration" on the invitation.
// Edited from the dashboard ("Timetable" card), stored in Turso settings key `programme` as a JSON list of
//   { time: '8:00 am', event: 'Tea Ceremony', desc: '...', family: true }
// Items flagged family are only sent to guests whose personal link is flagged as family (submissions.family = 1);
// everyone else, including the plain link, never receives them (see netlify/functions/gallery.mjs).
export const MAX_ITEMS = 30;
const LIMITS = { time: 20, event: 80, desc: 400 };

// Used until the couple save their own timetable.
export const DEFAULT_PROGRAMME = [
  { time: '8:00 am', event: 'Tea Ceremony', desc: 'An intimate gathering with immediate family members as Ryan and Crystal honour their loved ones and receive their blessings.', family: true },
  { time: '9:30 am', event: 'Guest Arrival', desc: 'Guests arrive, settle in and enjoy welcome refreshments ahead of the solemnization.', family: false },
  { time: '10:15 am', event: 'Solemnization', desc: 'Witness Ryan and Crystal exchange their vows and begin their next chapter together.', family: false },
  { time: '11:00 am', event: 'Photos & Mingling', desc: 'Time for photographs, congratulations and catching up with family and friends.', family: false },
  { time: '11:30 am', event: 'Wedding Reception', desc: 'Enjoy a meal together, accompanied by speeches, toasts and special moments with the newlyweds.', family: false },
  { time: '2:30 pm', event: 'Farewell', desc: 'A final opportunity to share your well wishes and send the newlyweds off as they begin their married life.', family: false },
];

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const clean = (it) => ({ time: text(it?.time, LIMITS.time), event: text(it?.event, LIMITS.event), desc: text(it?.desc, LIMITS.desc), family: it?.family === true });

// dashboard input -> { items, bad: [{ place, why }] }; rows left completely empty are dropped
export const parseProgramme = (input) => {
  const list = Array.isArray(input) ? input : [];
  const items = [], bad = [];
  list.forEach((raw, i) => {
    const it = clean(raw);
    if (!it.time && !it.event && !it.desc) return;
    if (!it.event) bad.push({ place: i + 1, why: 'needs an event name' });
    else items.push(it);
  });
  if (items.length > MAX_ITEMS) bad.push({ place: MAX_ITEMS + 1, why: `the timetable holds up to ${MAX_ITEMS} items` });
  return { items, bad };
};

// stored value -> items (the default programme until one is saved; a saved empty list stays empty)
export const readProgramme = (value) => {
  if (value === undefined || value === null || value === '') return DEFAULT_PROGRAMME.map((it) => ({ ...it }));
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? list.map(clean).filter((it) => it.event).slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
};

// what a guest is allowed to see
export const guestProgramme = (items, family) => items.filter((it) => family || !it.family).map(({ time, event, desc }) => ({ time, event, desc }));
