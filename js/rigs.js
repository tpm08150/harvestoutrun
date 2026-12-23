/* ── The rigs, as numbers ─────────────────────────────────────────────
   Metres, seconds, tonnes. `lat` is how hard the tyres can push sideways,
   `resp` how quickly it answers the wheel, `off` the share of top speed it
   keeps on the verge. Mass decides who moves when two of them meet.
   ───────────────────────────────────────────────────────────────────── */
export const RIGS = [
  { id: 'forklift', name: 'Forklift', tag: 'Off the line first, and glued to the floor.',
    top: 43, acc: 17, lat: 31, resp: 9, off: 0.55, mass: 4.2, w: 1.5, l: 3.2, eng: 1.15 },
  { id: 'scissor', name: 'Scissor Lift', tag: 'Slow, tall and proud of it.',
    top: 36, acc: 16, lat: 24, resp: 6, off: 0.45, mass: 2.8, w: 1.5, l: 2.9, eng: 1.5 },
  { id: 'van', name: 'Service Van', tag: 'Does everything. Smells of gaff tape.',
    top: 56, acc: 12.5, lat: 27, resp: 7.5, off: 0.6, mass: 2.4, w: 2.0, l: 5.2, eng: 0.95 },
  { id: 'boxtruck', name: 'Box Truck', tag: 'Fastest flat out. Moves other traffic along.',
    top: 63, acc: 9, lat: 23.5, resp: 5, off: 0.5, mass: 7, w: 2.4, l: 7.4, eng: 0.7 },
  { id: 'cart', name: 'Golf Cart', tag: 'Light, loose, and at home on the grass.', unlock: 'stars',
    top: 49, acc: 15, lat: 29, resp: 10, off: 0.86, mass: 0.7, w: 1.3, l: 2.6, eng: 1.35 },
  { id: 'blackout', name: 'The Blackout', tag: "Vance's own truck. He won't be needing it.", unlock: 'story',
    top: 65, acc: 11, lat: 27, resp: 6.5, off: 0.5, mass: 5, w: 2.3, l: 6.4, eng: 0.8 },
];
export const rigById = id => RIGS.find(r => r.id === id) || RIGS[2];
export const CART_STARS = 10;
