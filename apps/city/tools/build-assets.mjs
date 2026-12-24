#!/usr/bin/env node
// Builds apps/city's assets from a checkout of Pixel City 3 (github.com/leomancini/pixel-city-3).
// That project is a pregenerated choose-your-own-adventure: levels/<id>.json + <id>.jpg, 1,284
// levels, each picture a 512x512 JPEG saved at quality 100 (~310 KB, 394 MB in all).
//
//   node apps/city/tools/build-assets.mjs [path/to/pixel-city-3] [--quality 66] [--force]
//
// Writes, next to this folder:
//   pix/<id>.webp      every picture, still 512x512 (the panel shows it 1:1), as WebP
//   story/index.json   starting points, the slot word lists, which rides have a picture
//   story/c<N>.json    one file per character: all of its levels' text (the wording and its
//                      variants, where each option leads), without the prompts the pictures
//                      were generated from
//   fonts/             the game's pixel font and its licence
// Needs cwebp (brew install webp). Pictures that are already built and newer than their
// source are skipped; --force redoes them all.
import { readFile, writeFile, mkdir, readdir, stat, copyFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const QUALITY = Number(flag('--quality', 66));
const FORCE = args.includes('--force') && !!args.splice(args.indexOf('--force'), 1);
const SRC = resolve(args[0] || join(process.env.HOME, 'Developer/pixel-city-3'));
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = join(SRC, 'levels');

const run = (cmd, argv) => new Promise((done, fail) => {
  const p = spawn(cmd, argv, { stdio: ['ignore', 'ignore', 'inherit'] });
  p.on('error', fail);
  p.on('close', (code) => (code ? fail(new Error(`${cmd} exited ${code}`)) : done()));
});
const mtime = (path) => stat(path).then((s) => s.mtimeMs, () => 0);

for (const dir of ['pix', 'story', 'fonts']) await mkdir(join(OUT, dir), { recursive: true });

// ---- text ----
const index = JSON.parse(await readFile(join(LEVELS, 'index.json'), 'utf8'));
const files = (await readdir(LEVELS)).filter((f) => /^c\d+-d\d+(-\d|-t\d+)*\.json$/.test(f));
const byCharacter = new Map();
for (const file of files) {
  const { id, scene, options, next, arrive, beats, after, variants } = JSON.parse(await readFile(join(LEVELS, file), 'utf8'));
  const level = { scene, options, next };
  if (arrive) level.arrive = arrive;
  if (beats) level.beats = beats;
  if (after) level.after = after;
  if (variants?.length) level.variants = variants;
  const c = id.split('-')[0];
  if (!byCharacter.has(c)) byCharacter.set(c, {});
  byCharacter.get(c)[id] = level;
}
let textBytes = 0;
for (const [c, levels] of byCharacter) {
  const json = JSON.stringify(levels);
  textBytes += json.length;
  await writeFile(join(OUT, 'story', `${c}.json`), json);
}
await writeFile(join(OUT, 'story', 'index.json'), JSON.stringify({
  version: index.version, starts: index.starts, slots: index.slots, interiors: index.interiors,
}));
console.log(`story: ${files.length} levels, ${byCharacter.size} characters, ${(textBytes / 1024).toFixed(0)} KB`);

// ---- font ----
for (const f of ['AnalogMonoPlus.ttf', 'AnalogMonoPlus-LICENSE.txt']) await copyFile(join(SRC, 'public/fonts', f), join(OUT, 'fonts', f));

// ---- pictures ----
const ids = files.map((f) => f.slice(0, -5));
let made = 0, skipped = 0, bytes = 0, at = 0;
async function worker() {
  while (at < ids.length) {
    const id = ids[at++];
    const from = join(LEVELS, `${id}.jpg`), to = join(OUT, 'pix', `${id}.webp`);
    if (!FORCE && (await mtime(to)) > (await mtime(from))) skipped++;
    else {
      // -sharp_yuv keeps the hard colour edges of pixel art from smearing in the 4:2:0 chroma.
      await run('cwebp', ['-quiet', '-q', String(QUALITY), '-m', '6', '-sharp_yuv', from, '-o', to]);
      made++;
    }
    const { size } = await stat(to);   // (not `bytes += await ...`: the workers overlap)
    bytes += size;
  }
}
await Promise.all(Array.from({ length: Math.max(2, cpus().length - 1) }, worker));
console.log(`pix: ${ids.length} pictures (${made} made, ${skipped} up to date), ${(bytes / 1048576).toFixed(1)} MB at quality ${QUALITY}`);
