// Shared constants and DOM helpers.
export const SIZE = 720;   // the panel is 720 x 720 px
export const BAR = 64;     // height of the status bar (--bar in base.css)
export const $ = (sel, root = document) => root.querySelector(sel);
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
