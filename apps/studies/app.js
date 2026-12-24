// Studies: the colour studies from github.com/leomancini/raise-the-red-lantern-color-studies
// (a generated picture per colour, with type drifting across it), as looping videos that
// fill the panel. The pages are not run here: tools/make-videos.mjs draws each one in
// headless Chrome at the panel's size and records one full turn of its marquee, so the
// video loops without a seam. The player itself is apps/lib/loops.js.
import { mountLoops } from '../lib/loops.js';

export default {
  id: 'studies',
  name: 'Studies',
  icon: '<path d="M50 0V16M50 84V100" stroke="#f4f4f2" stroke-width="4"/><rect x="33" y="14" width="34" height="9" fill="#ffd23f"/><rect x="33" y="77" width="34" height="9" fill="#ffd23f"/><ellipse cx="50" cy="50" rx="38" ry="29" fill="#e8321e"/><path d="M50 21V79M33 24Q22 50 33 76M67 24Q78 50 67 76" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="3.5"/>',
  color: '#e8321e',   // the app's own colour: its icon's, and --spot inside it

  mount(root, os) {
    return mountLoops(root, os, {
      base: new URL('./videos/', import.meta.url),
      showMs: 30000,   // the type moves slowly; the site's own slideshow holds each for 30 s too
      empty: 'No videos yet. Run apps/studies/tools/make-videos.mjs.',
    });
  },
};
