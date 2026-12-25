# Quad OS

A small touch "web OS" for a 720×720 square display, built for a Raspberry Pi 4 with a
Waveshare 4inch DPI LCD (C). It is plain HTML, CSS and JavaScript with no build step and
no network dependency: the Pi serves it to itself and shows it in a full-screen browser.

## Tilt

If the panel sits slightly crooked in its enclosure, turn the whole picture in Settings, a
tenth of a degree at a time (or open the OS once with `?tilt=1` for 1° clockwise). The
device remembers it.

## What's in it

- **Home** — made for the square: a page is a three-by-three grid of square tiles that fills
  the window edge to edge, with corners concentric with the enclosure's. There is no status
  bar and there are no icons: a tile is a picture of its app as it was left, and the time
  and date are a tile too. Swipe sideways for the next
  page. Opening an app grows its window out of its tile to full screen. To close it, swipe
  up from the bottom edge: the window follows the finger, and flies back to its tile when
  dropped far enough up. Apps keep running in the background.
- **Node Machine** — plays [Node Machine](https://node-machine.zach.coffee/) sketches as looping videos
  that fill the panel. Put `*.nodemachine.json` files in `apps/render/sketches/`, list them in
  `index.json` there, and run `apps/render/tools/make-videos.py` (needs ffmpeg and Chrome) to
  turn them into the videos the app plays. It opens as a screensaver (ten seconds each, fading
  through black); touch it to take over: drag sideways for the next one. After thirty seconds untouched it is a screensaver again.
- **Raise the Red Lantern Color Studies** — the [Raise the Red Lantern colour studies](https://github.com/leomancini/raise-the-red-lantern-color-studies)
  as looping videos, played the same way as Node Machine (thirty seconds each as a screensaver).
  `apps/studies/tools/make-videos.mjs` makes the videos: it draws each study page in headless
  Chrome at the panel's size and records one repeat of its marquee (needs ffmpeg, Chrome, git
  and a network connection). Both apps share the player in `apps/lib/loops.js`.
- **Cat Toy** — something small that moves, for a cat to watch and paw at: a koi, a ladybird, a
  mouse, a laser dot and a Mac pointer, one to a page (swipe for the next). A paw that lands
  near the thing sends it off in a hurry. Side taps do nothing here, so a swat does not change the page.
- **Settings** — screen tilt, and Turn off screen: the screen goes dark (on the Pi the backlight
  is switched off too) until you tap it anywhere.

## Run it

Any static file server works:

```sh
python3 -m http.server 8720
```

Then open <http://127.0.0.1:8720>. On a larger screen the 720 px square scales to fit.
Add `?kiosk=1` to hide the mouse cursor.

## Put it on a Pi

```sh
deploy/deploy.sh user@your-pi
```

This copies the files to `~/quad-os`, installs a systemd user service that serves them on
`127.0.0.1:8720`, and adds a login autostart entry that opens Chromium in kiosk mode
(`deploy/kiosk.sh`). It expects Raspberry Pi OS with the labwc desktop, Chromium and
`wtype`.

To hide the cursor on a touch-only panel, `kiosk.sh` presses Super+Alt+H at startup. Bind
that key in `~/.config/labwc/rc.xml`:

```xml
<keyboard>
  <keybind key="W-A-h">
    <action name="WarpCursor" to="output" x="-1" y="-1"/>
    <action name="HideCursor"/>
  </keybind>
</keyboard>
```

## Writing an app

For Claude Code there is a skill, `.claude/skills/make-app`, that says how an app is made here:
the folder, the `os` object, the shared helpers in `apps/lib` (side taps, swipes, rows of
pages, long press), the panel's rules, and how to try it and ship it.

The shell is plain ES modules in `os/`, with no build step:

| File | What it does |
| --- | --- |
| `boot.js` | entry point: loads the apps, starts everything |
| `shell.js` | which apps exist, the home screen's pages, opening and closing apps, the swipe to close |
| `clock.js` | the clock tile: time, date, app chips |
| `notify.js`, `store.js`, `dom.js` | notifications, per-app storage, helpers |

Each app is a folder, `apps/<id>/`, with `app.js` and `app.css`. To add one, make the folder
and add its id to `apps/apps.js`:

```js
// apps/hello/app.js
export default {
  id: 'hello',
  name: 'Hello',
  mount(root, os) { root.textContent = 'Hello'; },  // called once
};
```

`os` gives an app namespaced storage (`os.store`), notifications (`os.notify`) and a status
chip on the clock tile (`os.chip`); see `os/shell.js`. An app has the whole 720 px square;
keep text and controls clear of the 25 px corner cuts. `color` is the app's own colour, `--spot` inside its window. An app that
fails to load is skipped and the rest of the OS still starts.

## Fonts

Inter by Rasmus Andersson, under the SIL Open Font License (`fonts/OFL.txt`).

## 3D simulator

`simulator/` shows Quad OS running on the screen of the enclosure model: open
<http://127.0.0.1:8720/simulator/>. Drag to orbit (all the way round, underneath too), scroll to zoom (also over the screen), double-click off the screen to
swing back to the front, or press 1 to 5 for the front, right, left, top and back views; the screen is the live OS and takes touches. The STL files in `simulator/models` are exported from the enclosure CAD, and
three.js is vendored in `simulator/vendor` (MIT), so it still needs no network.
