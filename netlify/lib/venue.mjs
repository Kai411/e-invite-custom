// Seating plan for the Attendance List tab: 20 round tables of 10 plus fixed blocks, on a snapping grid.
// Positions are grid cells (top-left corner). The preset follows the venue plan the couple shared:
// three columns of tables, the bridal table in the middle column, the buffet line at the foot of the
// first column and the registration table at the top right. Keep in step with VENUE in dashboard/index.html.
export const GRID = { cols: 16, rows: 27 };
export const TABLES = 20;
export const SEATS = 10;
export const CEREMONY_MAX = 80;

const block = (id, label, x, y, w, h) => ({ id, label, x, y, w, h });
export const presetVenue = () => {
  const items = [];
  const col = (x, rows) => rows.forEach((k) => items.push({ id: `t${items.length + 1}`, x, y: 3 + 3 * k, w: 2, h: 2 }));
  col(2, [0, 1, 2, 3, 4, 5]);       // tables 1-6
  col(6, [0, 1, 4, 5, 6, 7]);       // tables 7-12, around the bridal table
  col(10, [0, 1, 2, 3, 4, 5, 6, 7]); // tables 13-20
  items.push(block('bridal', 'Bridal table', 6, 9, 2, 5), block('buffet', 'Buffet line', 2, 21, 2, 5), block('reg', 'Registration', 12, 0, 4, 2));
  return items;
};

const SIZES = Object.fromEntries(presetVenue().map((i) => [i.id, i]));
const inside = (i) => i.x >= 0 && i.y >= 0 && i.x + i.w <= GRID.cols && i.y + i.h <= GRID.rows;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Saved value -> full list of items. Anything missing, misplaced or overlapping falls back to the preset spot.
export const readVenue = (value) => {
  let saved = {};
  try { for (const p of JSON.parse(value || '[]')) if (p && SIZES[p.id]) saved[p.id] = p; } catch { saved = {}; }
  const placed = [];
  for (const base of presetVenue()) {
    const s = saved[base.id];
    const at = s && Number.isInteger(s.x) && Number.isInteger(s.y) ? { ...base, x: s.x, y: s.y } : base;
    placed.push(inside(at) ? at : base);
  }
  return placed.some((a, i) => placed.some((b, j) => i < j && overlap(a, b))) ? presetVenue() : placed;
};

// Incoming layout from the dashboard -> stored list of {id, x, y}, or null when it doesn't fit the grid.
export const parseVenue = (list) => {
  if (!Array.isArray(list)) return null;
  const seen = new Map();
  for (const p of list) {
    if (!p || !SIZES[p.id] || !Number.isInteger(p.x) || !Number.isInteger(p.y)) return null;
    seen.set(p.id, { ...SIZES[p.id], x: p.x, y: p.y });
  }
  if (seen.size !== Object.keys(SIZES).length) return null;
  const items = [...seen.values()];
  if (!items.every(inside) || items.some((a, i) => items.some((b, j) => i < j && overlap(a, b)))) return null;
  return items.map(({ id, x, y }) => ({ id, x, y }));
};
