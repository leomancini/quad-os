#!/usr/bin/env node
// Turns the colour study pages into the looping videos the Studies app plays.
//
//   apps/studies/tools/make-videos.mjs [names…] [--repo DIR] [--set 0|1|2] [--fps 30] [--size 720]
//
// The pages come from github.com/leomancini/raise-the-red-lantern-color-studies: --repo
// points at a checkout, otherwise it is cloned into a temporary folder. Each page is opened
// in headless Chrome at the panel's size, its marquee is stepped by hand one frame at a
// time, and a picture of every frame goes to ffmpeg. A video is exactly one repeat of the
// marquee's words, so it loops without a seam.
// Needs Chrome (set CHROME if it is somewhere unusual), ffmpeg, git, and a network
// connection (the pages load their typefaces from Google Fonts).
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, rename, rm, mkdtemp, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'https://github.com/leomancini/raise-the-red-lantern-color-studies';
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../videos');
const PARALLEL = 4;

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i < 0 ? def : args.splice(i, 2)[1]; };
const fps = Number(opt('fps', 30)), size = Number(opt('size', 720)), set = Number(opt('set', 0));
let repo = opt('repo', '');
const only = args;

const tmp = await mkdtemp(join(tmpdir(), 'studies-'));
let chrome, server;
const tidy = async () => {
  server?.close();
  if (chrome && chrome.exitCode === null) { chrome.kill(); await new Promise((r) => chrome.once('exit', r)); }
  await rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
};
process.on('SIGINT', () => tidy().then(() => process.exit(1)));

try {
  if (!repo) {
    repo = join(tmp, 'repo');
    console.log(`cloning ${REPO}`);
    execFileSync('git', ['clone', '-q', '--depth', '1', REPO, repo], { stdio: 'inherit' });
  }
  repo = resolve(repo);

  // The order the site shows them in.
  const gallery = await readFile(join(repo, 'gallery.js'), 'utf8');
  const all = JSON.parse(gallery.match(/const PAGES = (\[.*?\]);/)[1]);
  const pages = only.length ? only : all;
  for (const p of pages) if (!all.includes(p)) throw new Error(`no study called "${p}" (there are: ${all.join(', ')})`);

  // Serve the checkout.
  const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
  server = createServer(async (req, res) => {
    const path = normalize(join(repo, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
    if (!path.startsWith(repo)) { res.writeHead(403).end(); return; }
    try {
      const data = await readFile(path);
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const site = `http://127.0.0.1:${server.address().port}`;

  // Chrome, driven over its debugging socket.
  const bin = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
  if (!bin) throw new Error('Chrome not found; set CHROME to its path');
  chrome = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${join(tmp, 'profile')}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', `--window-size=${size},${size}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((done, fail) => {
    let err = '';
    chrome.stderr.on('data', (d) => { err += d; const m = err.match(/DevTools listening on (ws:\/\/\S+)/); if (m) done(m[1]); });
    chrome.on('exit', () => fail(new Error('Chrome quit before it was ready')));
    setTimeout(() => fail(new Error('Chrome did not start')), 20000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = () => fail(new Error('cannot reach Chrome')); });
  let seq = 0;
  const waiting = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (!m.id || !waiting.has(m.id)) return;
    const [done, fail] = waiting.get(m.id);
    waiting.delete(m.id);
    m.error ? fail(new Error(m.error.message)) : done(m.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    waiting.set(++seq, [done, fail]);
    ws.send(JSON.stringify({ id: seq, method, params, sessionId }));
  });

  await mkdir(OUT, { recursive: true });
  const made = {};

  async function record(page) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const run = async (expression) => {
      const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`${page}: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };
    await call('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    await call('Page.enable');
    await call('Page.navigate', { url: `${site}/${page}.html?nofade${set ? `&t=${set}` : ''}` });
    // Wait until the page has shown itself (picture, typefaces and text in place), then take
    // hold of the marquee: one repeat of its words is the loop.
    const info = await run(`(async () => {
      const until = async (test) => { for (let n = 0; n < 300 && !test(); n++) await new Promise((r) => setTimeout(r, 100)); };
      await until(() => document.readyState === 'complete' && document.body.classList.contains('ready'));
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 1500));          // late typefaces: the page lays itself out again
      await document.fonts.ready;
      dispatchEvent(new Event('resize'));                      // one last layout with everything loaded
      const track = document.querySelector('.marquee.big .track');
      const anim = track.getAnimations()[0];
      anim.pause();
      const words = TEXTS[${JSON.stringify(page)}][${set}].big.length;
      const repeats = track.children.length / 2 / words;
      window.__seek = (ms) => { anim.currentTime = ms; };
      const missing = [...document.fonts].filter((f) => f.status === 'error').map((f) => f.family);
      return {
        period: anim.effect.getComputedTiming().duration / repeats,
        note: [...document.querySelectorAll('.meta span:not(.han)')].map((el) => el.textContent.trim()).join(' · '),
        opacity: getComputedStyle(document.body).opacity,
        missing: [...new Set(missing)],
      };
    })()`);
    if (!(info.period > 0)) throw new Error(`${page}: could not read the marquee's length`);
    if (info.opacity !== '1') throw new Error(`${page}: the page never finished fading in`);
    if (info.missing.length) throw new Error(`${page}: typefaces failed to load (${info.missing.join(', ')}); is the network up?`);
    const frames = Math.round(info.period / 1000 * fps);
    const file = `${page}.mp4`, part = join(OUT, `${file}.part`);
    const ffmpeg = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
      '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-maxrate', '8M', '-bufsize', '16M',
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-movflags', '+faststart', '-f', 'mp4', part], { stdio: ['pipe', 'inherit', 'inherit'] });
    const ended = new Promise((done, fail) => ffmpeg.on('exit', (code) => (code ? fail(new Error(`${page}: ffmpeg failed`)) : done())));
    ffmpeg.stdin.on('error', () => {});
    for (let k = 0; k < frames; k++) {
      await run(`__seek(${k * info.period / frames})`);
      const shot = await call('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: size, height: size, scale: 1 } });
      if (!ffmpeg.stdin.write(Buffer.from(shot.data, 'base64'))) await new Promise((r) => ffmpeg.stdin.once('drain', r));
    }
    ffmpeg.stdin.end();
    await ended;
    await rename(part, join(OUT, file));
    await send('Target.closeTarget', { targetId });
    made[page] = { file, name: page[0].toUpperCase() + page.slice(1), note: info.note };
    console.log(`${page}: ${frames} frames, ${(frames / fps).toFixed(1)} s`);
  }

  const queue = [...pages];
  await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
    while (queue.length) await record(queue.shift());
  }));

  // The list the app reads: every study that has a video, in the site's order.
  const indexPath = join(OUT, 'index.json');
  let before = [];
  try { before = JSON.parse(await readFile(indexPath, 'utf8')); } catch { /* first run */ }
  const list = all.map((p) => made[p] ?? before.find((v) => v.file === `${p}.mp4`)).filter((v) => v && existsSync(join(OUT, v.file)));
  await writeFile(indexPath, JSON.stringify(list, null, 2) + '\n');
  console.log(`${Object.keys(made).length} made this time; ${list.length} videos listed in ${indexPath}`);
} finally {
  await tidy();
}
