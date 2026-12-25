// Namespaced localStorage: each app gets its own keys.

// Drop everything the apps kept (their stores, and the stills of their videos), so that each
// starts afresh: done after a reboot of the Pi (os/boot.js) and by Settings > Reset. What is
// the device's own (the tilt, how apps are stepped through) stays.
export function forget() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith('quad:') || k.startsWith('quad.shot.'))
    .forEach((k) => localStorage.removeItem(k));
}

export function store(ns) {
  const key = (k) => `quad:${ns}:${k}`;
  return {
    get(k, fallback) {
      try {
        const v = localStorage.getItem(key(k));
        return v == null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(k, v) {
      try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { /* storage full or blocked */ }
    },
  };
}
