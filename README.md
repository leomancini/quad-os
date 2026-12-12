# Quad OS

A small touch "web OS" for a 720×720 square display, built for a Raspberry Pi 4 with a
Waveshare 4inch DPI LCD (C). It is plain HTML, CSS and JavaScript with no build step and
no network dependency: the Pi serves it to itself and shows it in a full-screen browser.

| Home | Timer | Calc | Stopwatch |
| --- | --- | --- | --- |
| ![Home](docs/home.png) | ![Timer](docs/timer.png) | ![Calc](docs/calc.png) | ![Stopwatch](docs/stopwatch.png) |

## Tilt

If the panel sits slightly crooked in its enclosure, open the OS once with `?tilt=1` to turn
the whole picture 1° clockwise (negative for anticlockwise, `?tilt=0` to clear). The device
remembers it.

## What's in it

- **Home** — a three-by-three grid of app previews with names underneath. A preview is a still picture
  of the app as it was last left, retaken each time it closes (apps keep running in the
  background, they are just not drawn). Opening an app grows its window out of the preview
  to full screen; closing shrinks it back.
- **Sketch** — finger drawing with colours, brush sizes, eraser, undo and clear. Supports
  several fingers at once.
- **Timer** — drag the ring to set up to 60 minutes or tap a preset length. Keeps running in the
  background and notifies when done.

- **Calc** — a four-function calculator with big keys.
- **Dice** — one to four dice; tap to roll.
- **Pairs** — a memory game: find the eight pairs of creatures in as few moves as you can.
- **Peek** — creatures pop out of nine holes; tap them before they hide. Thirty seconds a round.
- **Ghost** — ask it a question out loud, then tap it. It has opinions.
- **Pixel** — a 16×16 pixel-art editor with a 12-colour palette, erase, fill and undo.
- **Stopwatch** — start, stop and laps; keeps running in the background.

The status bar is always the same, on the home screen and over every app: a short date, any
app chips, the clock. It has no background; it floats over the app and inverts against
whatever is beneath it. There is no back button. Drag up from the bottom edge of an app and
it follows your finger, shrinking to a card, with the home screen dim and blurred behind:

- swipe up and let go to close it: the card shrinks back into its place on the home screen and the home
  screen comes forward;
- swipe up far enough to shrink the app, then pause, for the app switcher: the other apps slide in from the left as cards
  beside it. Drag sideways to browse, tap a card to open it, tap anywhere else for home;
- let go early and the app glides back into place.

A handle marks the edge for a second after an app opens, and again when you touch there.

The enclosure's window hides at least 5 px of each edge of the panel and has 25 px round
corners. `os/base.css` carries these as `--edge` and `--corner`; text and controls keep
clear of them, apps have matching round corners, and the area outside the window is painted
black.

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
| `bar.js` | status bar: date, chips, clock |
| `switcher.js` | the swipe-up gesture and the app switcher |
| `notify.js`, `store.js`, `dom.js` | notifications and beep, per-app storage, helpers |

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
chip in the bar (`os.chip`); see `os/shell.js`. An app's content starts below the status
bar (the safe area); only its background or a picture should run underneath. Give the app
its own colour there with `.app[data-app="<id>"] { background: … }` in its `app.css`. An app that
fails to load is skipped and the rest of the OS still starts.

## Fonts

Barlow by Jeremy Tribby, under the SIL Open Font License (`fonts/OFL.txt`).

## 3D simulator

`simulator/` shows Quad OS running on the screen of the enclosure model: open
<http://127.0.0.1:8720/simulator/>. Drag to orbit (all the way round, underneath too), scroll to zoom (also over the screen), double-click off the screen to
swing back to the front; the screen is the live OS and takes touches. The STL files in `simulator/models` are exported from the enclosure CAD, and
three.js is vendored in `simulator/vendor` (MIT), so it still needs no network.
