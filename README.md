# Quad OS

A small touch "web OS" for a 720×720 square display, built for a Raspberry Pi 4 with a
Waveshare 4inch DPI LCD (C). It is plain HTML, CSS and JavaScript with no build step and
no network dependency: the Pi serves it to itself and shows it in a full-screen browser.

| Home | Timer |
| --- | --- |
| ![Home](docs/home.png) | ![Timer](docs/timer.png) |

## Tilt

If the panel sits slightly crooked in its enclosure, turn the whole picture in Settings, a
tenth of a degree at a time (or open the OS once with `?tilt=1` for 1° clockwise). The
device remembers it.

## What's in it

- **Home** — made for the square: a page is a square grid of square tiles (two by two, or
  three by three) that fills the window edge to edge, with corners concentric with the
  enclosure's. There is no status bar; the time and date are a tile, which also shows a
  running timer. Swipe sideways for the next page. Opening an app grows its window out of
  its tile to full screen; closing shrinks it back. Apps keep running in the background.
- **Folders** — a tile can hold several apps and shows them as its own page in miniature.
  Tap it and it grows into that page; swipe up (it shrinks back as the finger goes), or tap
  between the tiles, to shut it. The sample apps below are in *Samples*, Render and Studies
  in *Custom*, and Settings in *System*.
- **Pairs** — a memory game: find the eight pairs of creatures in as few moves as you can.
- **Peek** — creatures pop out of nine holes; tap them before they hide. Thirty seconds a round.
- **Tic Tac** — noughts and crosses against the ghost, who is good but not perfect.
- **Slide** — the eight-tile sliding puzzle: put the numbers in order.
- **Dice** — one to four dice; tap to roll.
- **Ghost** — ask it a question out loud, then tap it. It has opinions.
- **Sketch** — finger drawing with colours, brush sizes, eraser, undo and clear. Supports
  several fingers at once.
- **Pixel** — a small pixel-art grid with a palette, fill, undo and clear.
- **Render** — plays [Node Machine](https://node-machine.zach.coffee/) sketches as looping videos
  that fill the panel. Put `*.nodemachine.json` files in `apps/render/sketches/`, list them in
  `index.json` there, and run `apps/render/tools/make-videos.py` (needs ffmpeg and Chrome) to
  turn them into the videos the app plays. It opens as a screensaver (ten seconds each, fading
  through black); touch it to take over: drag sideways for the next one, tap to show or hide
  the name. After thirty seconds untouched it is a screensaver again.
- **Studies** — the [Raise the Red Lantern colour studies](https://github.com/leomancini/raise-the-red-lantern-color-studies)
  as looping videos, played the same way as Render (thirty seconds each as a screensaver).
  `apps/studies/tools/make-videos.mjs` makes the videos: it draws each study page in headless
  Chrome at the panel's size and records one repeat of its marquee (needs ffmpeg, Chrome, git
  and a network connection). Both apps share the player in `apps/lib/loops.js`.
- **Timer** — drag the ring to set up to 60 minutes or tap a preset length. Keeps running in the
  background and notifies when done.
- **Settings** — screen tilt, and Power off: the screen goes dark (on the Pi the backlight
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

The shell is plain ES modules in `os/`, with no build step:

| File | What it does |
| --- | --- |
| `boot.js` | entry point: loads the apps, starts everything |
| `shell.js` | which apps exist, opening and closing them, where each rests on the home screen |
| `clock.js` | the clock tile: time, date, app chips |
| `switcher.js` | the swipe-up gesture and the app switcher |
| `notify.js`, `store.js`, `dom.js` | notifications and beep, per-app storage, helpers |

Each app is a folder, `apps/<id>/`, with `app.js` and `app.css`. To add one, make the folder
and add its id to `apps/apps.js`, either on the home screen itself or inside one of the
folders listed there (`{ folder, name, apps }`):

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
keep text and controls clear of the 25 px corner cuts. `color` is the app's own colour: the
accent in its icon (drawn with `currentColor`) and `--spot` inside its window. An app that
fails to load is skipped and the rest of the OS still starts.

## Fonts

Barlow by Jeremy Tribby, under the SIL Open Font License (`fonts/OFL.txt`).

## 3D simulator

`simulator/` shows Quad OS running on the screen of the enclosure model: open
<http://127.0.0.1:8720/simulator/>. Drag to orbit (all the way round, underneath too), scroll to zoom (also over the screen), double-click off the screen to
swing back to the front; the screen is the live OS and takes touches. The STL files in `simulator/models` are exported from the enclosure CAD, and
three.js is vendored in `simulator/vendor` (MIT), so it still needs no network.
