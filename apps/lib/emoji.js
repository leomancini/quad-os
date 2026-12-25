// Emoji as pictures. The panel's computer has no emoji font, so every emoji of the Mac's
// (Apple Color Emoji) is kept as a transparent 160 px picture in emoji/img/, named by its
// code points (emoji/make.sh makes them; they are not in the repository, and deploy.sh
// copies them over). Anywhere else (the web site, say) there are no pictures, and the emoji
// is plain text in the device's own emoji font. An app shows one with:
//
//   import { emojiEl } from '../lib/emoji.js';
//   host.append(emojiEl('🦁'));     an <img>, or where there are no pictures <span class="emoji">
const BASE = new URL('./emoji/img/', import.meta.url);

// The picture's file name for an emoji: its code points in hex, without the picture selector.
export const emojiKey = (s) => [...s].map((c) => c.codePointAt(0)).filter((cp) => cp !== 0xFE0F).map((cp) => cp.toString(16)).join('-');
export const emojiUrl = (s) => new URL(`${emojiKey(s)}.webp`, BASE).href;

// Whether there are pictures here is found out once, before any app is made, by asking for
// one, unless os/boot.js already knows this is a web host and not the panel. (Not left to each picture failing: the home screen's copy of an app is made of copies
// of its elements, and a copied <img> that fails later has nobody to turn it into text.)
let pictures = !globalThis.QuadNoPanel && await new Promise((done) => {
  const probe = new Image();
  probe.onload = () => done(true);
  probe.onerror = () => done(false);
  setTimeout(() => done(false), 4000);
  probe.src = emojiUrl('😀');
});
const text = (s) => Object.assign(document.createElement('span'), { className: 'emoji', textContent: s });
export function emojiEl(s, alt = '') {
  if (!pictures) return text(s);
  const img = new Image();
  img.alt = alt;
  img.onerror = () => img.replaceWith(text(s));   // this one emoji has no picture
  img.src = emojiUrl(s);
  return img;
}
