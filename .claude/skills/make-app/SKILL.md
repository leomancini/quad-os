---
name: make-app
description: Make a new app for Quad OS (the 720x720 touch "web OS" in this repo), or add a page, gesture or setting to an existing one. Use when asked to "make an app", "add an app", "new app for the quad", or to build something that runs on the Quad Computer's screen. Covers the app folder, the `os` object, the shared helpers in apps/lib (side taps, swipes, rows of pages, long press, fetch-ahead history, the video player, the puzzle frame, emoji), the design rules of the panel, and how to test, push and deploy.
---

# Make a Quad OS app

Quad OS is plain HTML, CSS and JavaScript modules with no build step. An app is a folder.
Read `README.md` ("Writing an app") and one small existing app before writing a new one:
`apps/seals` (one thing at a time, stepped through), `apps/cats` (a canvas that animates),
`apps/settings` (rows and buttons).

## The folder

```
apps/<id>/app.js    default export: the app
apps/<id>/app.css   loaded for you; prefix every class with two or three letters of the app (.ct-, .sl-)
```

```js
// apps/hello/app.js: begin with a comment that says what the app is and how it is used
import { nav } from '../lib/nav.js';

export default {
  id: 'hello',          // the folder's name
  name: 'Hello',
  color: '#3fd0ff',     // the app's own colour: --spot inside its window

  mount(root, os) {     // called once, at boot; the app stays mounted for good
    root.innerHTML = '<div class="hl"><div class="hl-page">Hello</div></div>';
    return {
      show() {},        // the app was opened: start timers, animation, fetching
      hide() {},        // it was closed: stop all of them
    };
  },
};
```

Then add the id to `apps/apps.js`, which is the home screen in order (nine tiles to a page).

## What `os` gives an app

- `os.store.get(key, fallback)` / `os.store.set(key, value)`: kept on the device under the app's own name. Keep whatever was showing, so the app comes back as it was left.
- `os.isOpen()`: whether the app is the one on screen.
- `os.picture()`: retake the app's home-screen picture (for a look that changes while closed, such as something that finished loading).
- `os.notify({ title, body })`: a toast; a tap on it opens the app.
- `os.chip(text)`: a short status on the clock tile.
- `os.home()`, `os.sleep()`, `os.scale()`.

The home screen has no icons: a tile is a copy of the app's window as it was left. So draw
something at mount, before the app is ever opened, and do not rely on ids being unique
(the copy has the same elements: query inside `root`, never `document`).

## Use the shared helpers, do not write your own touch code

Everything an app does with a finger goes through `apps/lib/nav.js`, so every app behaves
the same and follows Settings > Navigation (swipe, tap, or both). Its header comment is the
full reference; read it. In short:

```js
import { nav, trail, navMode, PITCH, SLIDE_MS, SLIDE_EASE, slideDim } from '../lib/nav.js';

nav(host, os, {
  slide: pageEl,            // the app's one page: stepping becomes a row of pages that follows
                            // the finger, with round corners, a gap and dimmed neighbours
  go(dir, instant) {},      // step: -1 back, 1 on. Fill the page with what comes next
  can(dir) {},              // optional: false when there is nothing that way
  tap(p, e) {},             // a tap that was not on a side (p is { x, y } in the 720)
  hold(p) {},               // a long press: the app's own settings (another set, another size)
  down(e, p) {}, up() {},   // every touch, first and last
  side(p) {},               // which side a point is on, if not the outer quarters; sides: false for none
});
```

- **A row the app builds itself** (three cards it moves, as Cameras, Soft and the video player do): pass `drag: { pages, start(), move(dx), end(dir) }` instead of `slide`. `pages` are the row's elements; nav.js gives them their round corners. Use `PITCH`, `SLIDE_MS`, `SLIDE_EASE` and `slideDim` for the spacing, glide and dimming so it matches the others.
- **Things fetched one after another** (a random Pokemon, a seal): `trail({ next })` keeps what has been seen, the way back through it, and the next one fetched ahead so a tap has it in hand.
- The strip along the bottom belongs to the shell (a swipe up closes the app). nav.js already leaves it alone.
- Never set a page's border radius yourself, and never add `pointerdown` listeners for stepping, tapping or holding. A control that must read its own touches (a slider) may, on its own element.

Other shared pieces:

- `apps/lib/loops.js`, `mountLoops(root, os, { base, showMs, first })`: a full-panel player for a folder of looping videos with a screensaver. Render and Studies are only this.
- `apps/lib/puzzles.js`, `mountPuzzle`: the frame of the three puzzle games (board, sizes on a long press, clock, "Solved!").
- `apps/lib/emoji.js`, `emojiEl('🦁')`: an emoji as a picture on the panel (which has no emoji font) and as text elsewhere.

If two apps need the same thing and it is not in `apps/lib` yet, put it there and use it
from both, not a copy in each.

## The panel's rules

- The picture is 720 x 720 px, about 72 mm: 10 px is 1 mm. A finger needs 80 px or more.
- The enclosure hides a strip of every edge (`--edge`, 5 px) and cuts the corners (`--corner`, 25 px). Keep text and controls clear. Something set in from the window sits `calc(var(--edge) + var(--gap))` in, with corners of `var(--tile)`, concentric with the window's.
- Colours and type come from `os/base.css`: `--text`, `--dim`, `--rule`, `--fill`, `--spot`; Inter for everything (`var(--display)` for headings and numbers). A pixel look brings its own font, as Meter and Pixel City do.
- Dark, flat, full bleed. No status bar, no title, no close button: the app is the whole square.
- Animate only `transform`, `translate` and `opacity`, or draw on one canvas. It is a Raspberry Pi 4: one video decoding at a time, nothing running while the app is closed (`hide()`).
- No network is assumed. An app that fetches must show something useful offline and fetch only while open. What needs a server-side proxy goes through `/proxy/` (`deploy/proxy.json`, `deploy/serve.py`, and `.htaccess` for the web site).
- Comments say what the thing is and why, in plain words, as the rest of the code does.

## Settings and the simulator

- A setting that belongs to one app but is changed in the Settings app is kept under that app's store name and read by the app in `show()` (see "Camera scan lines" in `apps/settings/app.js`).
- The 3D simulator (`simulator/`) marks the OS's page with `html.simulator`; use that class in CSS to leave out what only makes sense on the real panel.

## Try it

```sh
python3 -m http.server 8720     # then http://127.0.0.1:8720/#app=<id> opens the app directly
```

Check it in a 720 x 720 window: at rest, mid-swipe (the neighbours, the corners, the gap),
after a long press, and on the home screen (its tile). Look for errors in the console.
`http://127.0.0.1:8720/simulator/` shows it on the device.

## Ship it

- Commit and push to `main` only when Leo asks: a push deploys the web site (quad-os.leo.gd) through GitHub Actions.
- `deploy/deploy.sh` copies it to the Pi and restarts the browser there, only when Leo asks. It restarts the browser only if one is running: check afterwards that Chromium is up (`pgrep -x chromium`), and start `deploy/kiosk.sh` if it is not.
- Mention a new app in `README.md` under "What's in it".
