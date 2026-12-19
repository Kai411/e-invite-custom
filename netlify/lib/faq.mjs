// The FAQ ("Good to know" on the invitation, page 2 of the keepsake PDF).
// Edited from the dashboard ("FAQ" card), stored in Turso settings key `faq` as a JSON list of { q, a }.
// In an answer, **words** are shown in bold, {rsvp_by} becomes the reply-by date set in the dashboard,
// and a phone number starting with + becomes a tap-to-call link.
// DEFAULT_FAQ is copied in dashboard/index.html (FAQ_DEFAULT) and index.html (FAQ_DEFAULT): change all three.
export const MAX_ITEMS = 15;
export const LIMITS = { q: 120, a: 600 };

// Used until the couple save their own FAQ.
export const DEFAULT_FAQ = [
  { q: 'When should I RSVP by?', a: 'Kindly RSVP by {rsvp_by}.' },
  { q: 'What should I wear?', a: 'The dress code is semi-formal, with champagne, beige, taupe and other earthy neutral tones. White, off-white, cream and grey colours are **not allowed**.' },
  { q: 'Where can I park?', a: 'Parking is available next to the venue. Please follow the parking instructions provided upon arrival.' },
  { q: 'Will the wedding be held indoors or outdoors?', a: 'The celebration will include outdoor areas at K’Seena House. We recommend wearing comfortable footwear suitable for garden and outdoor spaces.' },
  { q: 'Can I bring a plus-one?', a: 'The number of pax reserved for you is stated in the invitation, as seating is limited. If you’d like to enquire about bringing a plus-one, please reach out to us. We’ll do our best to accommodate where possible and update you once we have a better idea of the final headcount.' },
  { q: 'Who can I contact if I have questions?', a: 'If you’ve got any questions, just get in touch with our lovely Maid of Honour, Diana, on +6011-23238149.' },
];

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const clean = (it) => ({ q: text(it?.q, LIMITS.q), a: text(it?.a, LIMITS.a) });

// dashboard input -> { items, bad: [{ place, why }] }; rows left completely empty are dropped
export const parseFaq = (input) => {
  const list = Array.isArray(input) ? input : [];
  const items = [], bad = [];
  list.forEach((raw, i) => {
    const it = clean(raw);
    if (!it.q && !it.a) return;
    if (!it.q) bad.push({ place: i + 1, why: 'needs a question' });
    else if (!it.a) bad.push({ place: i + 1, why: 'needs an answer' });
    else items.push(it);
  });
  if (items.length > MAX_ITEMS) bad.push({ place: MAX_ITEMS + 1, why: `the FAQ holds up to ${MAX_ITEMS} questions` });
  return { items, bad };
};

// stored value -> items (the default FAQ until one is saved; a saved empty list stays empty)
export const readFaq = (value) => {
  if (value === undefined || value === null || value === '') return DEFAULT_FAQ.map((it) => ({ ...it }));
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? list.map(clean).filter((it) => it.q && it.a).slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
};
