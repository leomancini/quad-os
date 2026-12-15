// Render: plays Node Machine sketches (made at node-machine.zach.coffee) as looping
// videos that fill the panel. The app does not draw a sketch itself: tools/make-videos.py
// turns each *.nodemachine.json in sketches/ into a video in videos/ beforehand, using
// the engine in engine.js, and this only plays them.
// The player itself (screensaver, dragging, names) is apps/lib/loops.js.
import { mountLoops } from '../lib/loops.js';

export default {
  id: 'render',
  name: 'Render',
  icon: '<g fill="none" stroke-width="7" stroke-linecap="round"><path d="M30 52 A18 18 0 0 1 48 70" stroke="#f4f4f2"/><path d="M30 37 A33 33 0 0 1 63 70" stroke="#ff4a1c"/><path d="M30 22 A48 48 0 0 1 78 70" stroke="#5a5a57"/></g><circle cx="30" cy="70" r="5" fill="#f4f4f2"/>',

  mount(root, os) {
    return mountLoops(root, os, {
      base: new URL('./videos/', import.meta.url),
      showMs: 10000,
      empty: 'No videos yet. Run apps/render/tools/make-videos.py.',
    });
  },
};
