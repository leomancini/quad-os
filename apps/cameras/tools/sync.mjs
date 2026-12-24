#!/usr/bin/env node
// Rewrites ../list.js, the camera list the app ships with, from the Live World Cameras
// project (github.com/leomancini/live-world-cameras, src/configs/*.json): the same files
// live-world-cameras.leo.gd is built from. The app also checks that folder itself, a few
// times a day while it is open, so this only needs running to freshen what a device starts
// with before it has ever been online.
//
//   node apps/cameras/tools/sync.mjs            from GitHub
//   node apps/cameras/tools/sync.mjs <folder>   from a local checkout's src/configs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const API = 'https://api.github.com/repos/leomancini/live-world-cameras/contents/src/configs';
const out = new URL('../list.js', import.meta.url);
const local = process.argv[2];

// Only what the app uses, so a stray field upstream cannot grow the file.
const camera = (c) => {
  const o = { type: String(c.type), source: String(c.source), label: String(c.label ?? '') };
  if (c.location && c.location !== c.label) o.location = String(c.location);
  if (c.startTime) o.startTime = Number(c.startTime);
  return o;
};
const view = (sha, data) => ({ sha, name: String(data.metadata?.name ?? ''), cameras: data.cameras.map(camera) });
// The id git gives a file, so a local run and a run against GitHub agree.
const blobSha = (buf) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

const views = {};
if (local) {
  for (const file of readdirSync(local).filter((f) => f.endsWith('.json')).sort()) {
    const buf = readFileSync(join(local, file));
    views[file.slice(0, -5)] = view(blobSha(buf), JSON.parse(buf));
  }
} else {
  const files = await (await fetch(API, { headers: { accept: 'application/vnd.github+json' } })).json();
  if (!Array.isArray(files)) throw new Error(`GitHub: ${files.message ?? 'unexpected reply'}`);
  for (const f of files.filter((f) => f.name.endsWith('.json'))) {
    views[f.name.slice(0, -5)] = view(f.sha, await (await fetch(f.download_url)).json());
  }
}
const count = Object.values(views).reduce((n, v) => n + v.cameras.length, 0);
writeFileSync(out,
  `// The cameras, as of ${new Date().toISOString().slice(0, 10)}: written by tools/sync.mjs from the Live World Cameras\n` +
  `// project's src/configs (${Object.keys(views).length} views, ${count} cameras). Do not edit by hand.\n` +
  `export default ${JSON.stringify({ views }, null, 1)};\n`);
console.log(`${Object.keys(views).length} views, ${count} cameras -> ${out.pathname}`);
