# Quad OS

A small touch "web OS" for a 720×720 square display, built for a Raspberry Pi 4 with a
Waveshare 4inch DPI LCD (C). It is plain HTML, CSS and JavaScript with no build step and
no network dependency: the Pi serves it to itself and shows it in a full-screen browser.

| Home | Gallery | Timer | Calc | Stopwatch |
| --- | --- | --- | --- | --- |
| ![Home](docs/home.png) | ![Gallery](docs/gallery.png) | ![Timer](docs/timer.png) | ![Calc](docs/calc.png) | ![Stopwatch](docs/stopwatch.png) |

## What's in it

- **Home** — a small clock, the date, and a round-cornered live icon for each app.
- **Gallery** — nine generated artworks. Tap for full screen, swipe sideways to browse,
  swipe down to close, tap to hide the controls.
- **Sketch** — finger drawing with colours, brush sizes, eraser, undo and clear. Supports
  several fingers at once.
- **Timer** — drag the ring to set up to 60 minutes or tap a preset length. Keeps running in the
  background and notifies when done.

- **Calc** — a four-function calculator with big keys.
- **Pixel** — a 16×16 pixel-art editor with a 12-colour palette, erase, fill and undo.
- **Stopwatch** — start, stop and laps; keeps running in the background.

There is no back button. Drag up from the bottom edge of an app and it follows your finger,
shrinking to a card with the other apps in a row beside it, while the home screen comes
forward out of a blur behind:

- flick up, or drag most of the way up, to go home;
- let go part way for the app switcher: drag sideways to browse, tap a card to open it, tap
  anywhere else for home.

A handle marks the edge for a second after an app opens, and again when you touch there.

The enclosure's window hides about 8 px of each edge of the panel and has 25 px round
corners. `os.css` carries these as `--edge` and `--corner`; backgrounds run full bleed, and
text and controls keep clear of them. The area outside the window is painted black, so the
picture has the same round corners as the enclosure.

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

Apps are single files in `apps/` that register themselves:

```js
Quad.register({
  id: 'hello',
  name: 'Hello',
  tile(face, os) { face.textContent = 'hi'; },      // the home-screen tile
  mount(root, os) { root.textContent = 'Hello'; },  // called once, on first open
});
```

`os` gives an app namespaced storage (`os.store`), notifications (`os.notify`), a status
chip in the bar (`os.chip`), and full-screen mode (`os.immersive`). See `os.js`.

## Fonts

Barlow by Jeremy Tribby, under the SIL Open Font License (`fonts/OFL.txt`).

## 3D simulator

`simulator/` shows Quad OS running on the screen of the enclosure model: open
<http://127.0.0.1:8720/simulator/>. Drag to orbit (all the way round, underneath too), scroll to zoom (also over the screen), double-click off the screen to
swing back to the front; the screen is the live OS and takes touches. The STL files in `simulator/models` are exported from the enclosure CAD, and
three.js is vendored in `simulator/vendor` (MIT), so it still needs no network.
