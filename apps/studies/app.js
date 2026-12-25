// Studies: the colour studies from github.com/leomancini/raise-the-red-lantern-color-studies
// (a generated picture per colour, with type drifting across it), as looping videos that
// fill the panel. The pages are not run here: tools/make-videos.mjs draws each one in
// headless Chrome at the panel's size and records one full turn of its marquee, so the
// video loops without a seam. The player itself is apps/lib/loops.js.
import { mountLoops } from '../lib/loops.js';

export default {
  id: 'studies',
  name: 'Raise the Red Lantern Color Studies',
  color: '#e8321e',   // the app's own colour: --spot inside it

  mount(root, os) {
    return mountLoops(root, os, {
      base: new URL('./videos/', import.meta.url),
      showMs: 30000,   // the type moves slowly; the site's own slideshow holds each for 30 s too
      empty: 'No videos yet. Run apps/studies/tools/make-videos.mjs.',
    });
  },
};
