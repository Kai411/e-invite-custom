// Our Story words: one entry per story stage (same order as the timeline photos, see STORY_SLOTS in gallery.mjs).
// Edited from the dashboard ("Timeline text" card), stored in Turso settings key `story_text` as a JSON list of
//   { label: '2024', title: 'The First Seed', kicker: 'It began with a simple hello.', text: '...', caption: '...' }
// On phones the words share the screen with the photo and the centred plant, so they are capped:
// STORY_MAX counts the short line (kicker) and the story text together. It was measured on 360 to 390 px wide
// phones with the longest label and title the limits allow (see the PR that added this file).
export const STORY_MAX = 200;
export const LIMITS = { label: 22, title: 20, kicker: 60, caption: 26 };

// Used until the couple save their own words; index.html carries the same text so the page never waits for it.
export const DEFAULT_STORY_TEXT = [
  { label: '2024', title: 'The First Seed', kicker: 'It began with a simple hello.', text: 'When we first crossed paths in 2024, a conversation turned into a connection neither of us expected.', caption: 'Where it all began' },
  { label: 'The early days', title: 'A Sweet Beginning', kicker: 'The little moments', text: 'Love grew quietly through shared laughter, unexpected moments and small kindnesses that never went unnoticed.', caption: 'The little things' },
  { label: 'The journey', title: 'Growing Together', kicker: 'Adventures and little things', text: 'From Hong Kong to China, Japan and Singapore, we learned the best adventures are about who you share them with.', caption: 'Better together' },
  { label: 'A promise for always', title: 'The Next Chapter', kicker: '', text: 'With love as our foundation and God’s grace to guide us, a little seed now blooms into a lifetime of choosing each other.', caption: 'Forever starts here' },
];
export const STAGE_COUNT = DEFAULT_STORY_TEXT.length;

const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const clean = (raw, i) => {
  const d = DEFAULT_STORY_TEXT[i];
  const it = { label: line(raw?.label, LIMITS.label), title: line(raw?.title, LIMITS.title), kicker: line(raw?.kicker, LIMITS.kicker) };
  it.text = line(raw?.text, Math.max(0, STORY_MAX - it.kicker.length));
  it.caption = line(raw?.caption, LIMITS.caption);
  if (!it.title) it.title = d.title;
  return it;
};

// dashboard input -> { items, bad: [{ place, why }] }; nothing is cut silently: too long is an error
export const parseStoryText = (input) => {
  const list = Array.isArray(input) ? input : [];
  const items = [], bad = [];
  for (let i = 0; i < STAGE_COUNT; i++) {
    const raw = list[i] || {};
    const len = (k) => line(raw[k], 10000).length;
    if (!line(raw.title, 100)) bad.push({ place: i + 1, why: 'needs a title' });
    for (const k of Object.keys(LIMITS)) if (len(k) > LIMITS[k]) bad.push({ place: i + 1, why: `${k} is over ${LIMITS[k]} characters` });
    if (len('kicker') + len('text') > STORY_MAX) bad.push({ place: i + 1, why: `short line and story are over ${STORY_MAX} characters together` });
    items.push(clean(raw, i));
  }
  return { items, bad };
};

// stored value -> STAGE_COUNT items (the default words until some are saved)
export const readStoryText = (value) => {
  let list = null;
  try { list = JSON.parse(value || 'null'); } catch { /* use the default */ }
  if (!Array.isArray(list) || !list.length) return DEFAULT_STORY_TEXT.map((it) => ({ ...it }));
  return Array.from({ length: STAGE_COUNT }, (_, i) => (list[i] ? clean(list[i], i) : { ...DEFAULT_STORY_TEXT[i] }));
};
