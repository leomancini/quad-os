#!/usr/bin/env node
// Makes apps/infinite/data/things.json: the snapshot the app plays from.
//
//   node apps/infinite/tools/build-snapshot.mjs [path to infinite-pixel-machine] [--vendor]
//
// It reads (never writes) the Infinite Pixel Machine project's src/demo.json: the drawings
// its own demo mode (?key=DEMO) plays. That file is made by the project's
// scripts/build-demo.mjs from its database, and holds only drawings that still make sense
// on a day other than the one they were drawn for (a creature, a piece of history; no
// holiday, hour, weekday, bloom or news: the rule is the project's scripts/evergreen.mjs).
// So what plays here is exactly what plays there, and there is one definition of it: to
// change the set, change that rule, run `npm run demo` in the project, then this.
// Then it lets some of the drawings fall, with the same physics as the app, until the heap
// reaches the line the display keeps it at, and saves that heap: it is what the app opens
// on. The result is the same every time for the same drawings (the falls are seeded).
//
// --vendor also refreshes lib/matter.js and fonts/ from the project's node_modules.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, '..');
const args = process.argv.slice(2);
const vendor = args.includes('--vendor');
const src = resolve(args.find((a) => !a.startsWith('--')) || join(appDir, '../../../infinite-pixel-machine'));
const demoFile = join(src, 'src/demo.json');
if (!existsSync(demoFile)) {
  console.error(`No src/demo.json in ${src}. Pass the path to the infinite-pixel-machine project.`);
  process.exit(1);
}

if (vendor) {
  const umd = readFileSync(join(src, 'node_modules/matter-js/build/matter.min.js'), 'utf8');
  writeFileSync(join(appDir, 'lib/matter.js'),
    '// matter-js 0.20.0 by @liabru (MIT), the minified build wrapped as an ES module: the physics of the heap.\n' +
    "// Made by tools/build-snapshot.mjs --vendor from the original project's node_modules; do not edit.\n" +
    `const scope = {};\n(function () {\n${umd}\n}).call(scope);\nexport default scope.Matter;\n`);
  const font = join(src, 'node_modules/@fontsource/silkscreen');
  copyFileSync(join(font, 'files/silkscreen-latin-400-normal.woff2'), join(appDir, 'fonts/silkscreen-400.woff2'));
  copyFileSync(join(font, 'LICENSE'), join(appDir, 'fonts/OFL.txt'));
}

const M = (await import('../lib/matter.js')).default;
const { normalizeItem, makeBody, STAGE, CELL } = await import('../lib/pile.js');

// ---- the drawings ----
const demo = JSON.parse(readFileSync(demoFile, 'utf8'));
const things = [];
let bad = 0;
for (const raw of demo.items || []) {
  const item = normalizeItem(raw);
  // Every drawing there has an id that never changes (made from the moment it was drawn).
  if (!item || !raw.id || item.w < 4 || item.h < 4) { bad++; continue; }
  things.push({ id: raw.id, date: String(raw.at || '').slice(0, 10), ...item });
}

// ---- the heap it opens on ----
function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry(720);
const rand = (a, b) => a + random() * (b - a);
const HEAP_LINE = 0.4 * STAGE;   // the heap fills the bottom 60% of the panel

const engine = M.Engine.create({ enableSleeping: true });
engine.gravity.y = 1;
const WALL = 200;
M.Composite.add(engine.world, [
  M.Bodies.rectangle(STAGE / 2, STAGE + WALL / 2, STAGE * 3, WALL, { isStatic: true, friction: 1 }),
  M.Bodies.rectangle(-WALL / 2, 0, WALL, 40000, { isStatic: true }),
  M.Bodies.rectangle(STAGE + WALL / 2, 0, WALL, 40000, { isStatic: true }),
]);
const order = things.map((_, i) => i);
for (let i = order.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [order[i], order[j]] = [order[j], order[i]];
}
const bodies = [];
const step = (n) => { for (let i = 0; i < n; i++) M.Engine.update(engine, 1000 / 60); };
const top = () => Math.min(STAGE, ...bodies.map((b) => b.bounds.min.y));
for (const index of order) {
  const thing = things[index];
  const margin = Math.min(STAGE / 2 - 10, (thing.w * CELL) / 2 + 24);
  const body = makeBody(M, thing, rand(margin, STAGE - margin), -thing.h * CELL - 40, { angle: rand(-0.4, 0.4) });
  M.Body.setAngularVelocity(body, rand(-0.04, 0.04));
  M.Composite.add(engine.world, body);
  bodies.push(body);
  step(150);
  if (top() <= HEAP_LINE + 12 || bodies.length >= 80) break;
}
step(1200);   // let it all come to rest
const round = (n, to) => Math.round(n * to) / to;
const pile = bodies.map((b) => ({
  id: b.plugin.thing.id,
  x: round(b.position.x, 10),
  y: round(b.position.y, 10),
  a: round(b.angle, 1000),
  ox: round(b.plugin.offset.x, 100),
  oy: round(b.plugin.offset.y, 100),
}));

const built = demo.built || new Date().toISOString().slice(0, 10);
const from = `infinite-pixel-machine: src/demo.json (${demo.rule || 'its demo set'})`;
const file = join(appDir, 'data/things.json');
// One thing per line: the file stays readable and diffs stay small.
writeFileSync(file,
  `{"built":${JSON.stringify(built)},"from":${JSON.stringify(from)},\n"things":[\n` +
  things.map((t) => JSON.stringify(t)).join(',\n') +
  `\n],\n"pile":${JSON.stringify(pile)}}\n`);
console.log(`${(demo.items || []).length} drawings in the project's demo set: ${things.length} kept, ${bad} not drawable.`);
console.log(`Opening heap: ${pile.length} things, top at ${Math.round(top())} px. Wrote ${file} (${Math.round(readFileSync(file).length / 1024)} KB).`);
