// Studies: the colour studies from github.com/leomancini/raise-the-red-lantern-color-studies
// (a generated picture per colour, with type drifting across it), as looping videos that
// fill the panel. The pages are not run here: tools/make-videos.mjs draws each one in
// headless Chrome at the panel's size and records one full turn of its marquee, so the
// video loops without a seam. The player itself is apps/lib/loops.js.
import { mountLoops } from '../lib/loops.js';

export default {
  id: 'studies',
  name: 'Studies',
  icon: '<path d="M50 8 V22 M50 78 V94" stroke="#f4f4f2" stroke-width="5" stroke-linecap="round"/><rect x="34" y="20" width="32" height="8" rx="2" fill="#ffd23f"/><rect x="34" y="72" width="32" height="8" rx="2" fill="#ffd23f"/><ellipse cx="50" cy="50" rx="30" ry="24" fill="#ff4a1c"/><path d="M50 26 V74 M36 29 Q28 50 36 71 M64 29 Q72 50 64 71" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="3"/>',

  mount(root, os) {
    return mountLoops(root, os, {
      base: new URL('./videos/', import.meta.url),
      showMs: 30000,   // the type moves slowly; the site's own slideshow holds each for 30 s too
      empty: 'No videos yet. Run apps/studies/tools/make-videos.mjs.',
    });
  },
};
