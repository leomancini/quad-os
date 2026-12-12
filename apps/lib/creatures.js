// Shared by the games: eight little creatures.
// The creatures, drawn on a 100x100 square. Each has a body, some eyes and a mouth.
export const EYE = (x, y, r = 7) =>
  `<g class="pr-eye"><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + 1.5}" cy="${y + 1}" r="${r * 0.48}" fill="#000"/></g>`;
export const LINE = 'fill="none" stroke="#000" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"';
export const CREATURES = [
  // round and pleased
  `<circle cx="50" cy="52" r="38" fill="#ff4a1c"/>${EYE(37, 44)}${EYE(63, 44)}<path d="M36 64 Q50 78 64 64" ${LINE}/>`,
  // square, one big eye, unimpressed
  `<rect x="14" y="16" width="72" height="72" fill="#ffd23f"/>${EYE(50, 42, 14)}<path d="M36 72 H64" ${LINE}/>`,
  // triangle, surprised
  `<path d="M50 8 L92 88 H8 Z" fill="#1fb89a"/>${EYE(40, 58, 6)}${EYE(60, 58, 6)}<circle cx="50" cy="76" r="5" fill="#000"/>`,
  // wide, three eyes
  `<rect x="6" y="30" width="88" height="48" rx="24" fill="#6f7dff"/>${EYE(30, 48, 6)}${EYE(50, 46, 6)}${EYE(70, 48, 6)}<path d="M40 64 Q50 72 60 64" ${LINE}/>`,
  // blob with its tongue out
  `<path d="M22 30 Q50 2 78 28 Q98 52 80 78 Q52 98 24 82 Q2 56 22 30 Z" fill="#ff8ac4"/>${EYE(38, 42)}${EYE(62, 42)}<path d="M36 62 H64" ${LINE}/><path d="M46 62 V72 Q51 78 56 72 V62 Z" fill="#ff4a1c" stroke="#000" stroke-width="3"/>`,
  // tall, with an antenna and a zigzag mouth
  `<path d="M50 20 V6" stroke="#8fd14f" stroke-width="4"/><circle cx="50" cy="6" r="5" fill="#8fd14f"/><rect x="26" y="20" width="48" height="72" fill="#8fd14f"/>${EYE(50, 44, 10)}<path d="M36 72 L43 66 L50 72 L57 66 L64 72" ${LINE}/>`,
  // ghost
  `<path d="M16 92 V46 A34 34 0 0 1 84 46 V92 L72.7 80 L61.3 92 L50 80 L38.7 92 L27.3 80 Z" fill="#f4f4f2"/>${EYE(38, 46)}${EYE(62, 46)}<ellipse cx="50" cy="66" rx="6" ry="8" fill="#000"/>`,
  // diamond with a toothy grin
  `<path d="M50 4 L96 50 L50 96 L4 50 Z" fill="#b07cff"/>${EYE(38, 42, 6)}${EYE(62, 42, 6)}<path d="M34 58 H66 V66 Q50 78 34 66 Z" fill="#fff" stroke="#000" stroke-width="3" stroke-linejoin="round"/><path d="M42 58 V70 M50 58 V73 M58 58 V70" stroke="#000" stroke-width="2"/>`,
];
export const GHOST = 6;   // index of the ghost
