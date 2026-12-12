// Namespaced localStorage: each app gets its own keys.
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
