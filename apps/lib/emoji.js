// Emoji as pictures. The panel's computer has no emoji font, so every emoji of the Mac's
// (Apple Color Emoji) is kept as a transparent 160 px picture in emoji/img/, named by its
// code points (emoji/make.sh makes them; they are not in the repository, and deploy.sh
// copies them over). An app shows one with an <img>:
//
//   import { emojiUrl } from '../lib/emoji.js';
//   img.src = emojiUrl('🦁');
const BASE = new URL('./emoji/img/', import.meta.url);

// The picture's file name for an emoji: its code points in hex, without the picture selector.
export const emojiKey = (s) => [...s].map((c) => c.codePointAt(0)).filter((cp) => cp !== 0xFE0F).map((cp) => cp.toString(16)).join('-');
export const emojiUrl = (s) => new URL(`${emojiKey(s)}.webp`, BASE).href;
