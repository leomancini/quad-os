// Render: plays Node Machine sketches (made at node-machine.zach.coffee) as looping
// videos that fill the panel. The app does not draw a sketch itself: tools/make-videos.py
// turns each *.nodemachine.json in sketches/ into a video in videos/ beforehand, using
// the engine in engine.js, and this only plays them.
// The player itself (screensaver, dragging, names) is apps/lib/loops.js.
import { mountLoops } from '../lib/loops.js';

export default {
  id: 'render',
  name: 'Render',
  icon: [0, 1, 2, 3].flatMap((y) => [0, 1, 2, 3].map((x) =>
    `<circle cx="${17 + 22 * x}" cy="${17 + 22 * y}" r="${3 + 1.25 * (x + y)}" fill="${x + y > 3 ? 'currentColor' : '#f4f4f2'}"/>`)).join(''),
  color: '#3fd0ff',   // the app's own colour: its icon's, and --spot inside it

  mount(root, os) {
    return mountLoops(root, os, {
      base: new URL('./videos/', import.meta.url),
      showMs: 10000,
      empty: 'No videos yet. Run apps/render/tools/make-videos.py.',
    });
  },
};
