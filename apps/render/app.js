// Render: plays Node Machine sketches (made at node-machine.zach.coffee) as looping
// videos that fill the panel. The app does not draw a sketch itself: tools/make-videos.py
// turns each *.nodemachine.json in sketches/ into a video in videos/ beforehand, using
// the engine in engine.js, and this only plays them.
// The player itself (screensaver, dragging, names) is apps/lib/loops.js.
import { mountLoops } from '../lib/loops.js';

export default {
  id: 'render',
  name: 'Node Machine',
  color: '#3fd0ff',   // the app's own colour: --spot inside it

  mount(root, os) {
    return mountLoops(root, os, {
      base: new URL('./videos/', import.meta.url),
      showMs: 10000,
      first: 'magic-pool.mp4',   // what a new device (or a first visit to the site) opens on
      empty: 'No videos yet. Run apps/render/tools/make-videos.py.',
    });
  },
};
