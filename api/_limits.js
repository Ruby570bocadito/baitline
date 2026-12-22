// The abuse limits of the site's server functions: how many calls an IP, and this instance, may make, and the answers
// kept for a while. Each function has its own counters: they live in the memory of one instance, nothing is written
// anywhere, and no IP is kept past the UTC midnight. No dependencies and no imports, so any function can be deployed
// without the others (api/explain.js stays behind while "Explain it to me" is off).
//
// The file starts with "_" so Vercel does not turn it into a function of its own. Tests: test/explain.test.ts, and the
// limits of each function in its own test.

const dayOf = (/** @type {number} */ t) => new Date(t).toISOString().slice(0, 10);
/** Seconds to the next UTC midnight (at least 1). */
export const toMidnight = (/** @type {number} */ t) => Math.max(1, Math.ceil((Date.parse(`${dayOf(t)}T00:00:00Z`) + 864e5 - t) / 1000));

/** A token bucket per key (perMinute, refilled over a minute) and a count per UTC day. The oldest key is forgotten
 *  first when maxKeys are remembered, and every key at the end of the UTC day: no IP is kept past midnight.
 *  @param {{ perMinute: number, perDay: number, maxKeys: number, now?: () => number }} o */
export function createLimiter({ perMinute, perDay, maxKeys, now = Date.now }) {
  const keys = new Map();
  let today = '';
  return {
    /** @returns {{ ok: true } | { ok: false, reason: 'minute' | 'day', retryAfter: number }} */
    take(/** @type {string} */ key) {
      const t = now();
      const day = dayOf(t);
      if (day !== today) {
        keys.clear();
        today = day;
      }
      let b = keys.get(key);
      if (b) keys.delete(key);
      else {
        while (keys.size >= maxKeys) keys.delete(keys.keys().next().value);
        b = { tokens: perMinute, at: t, day, count: 0 };
      }
      keys.set(key, b);
      b.tokens = Math.min(perMinute, b.tokens + (Math.max(0, t - b.at) / 60_000) * perMinute);
      b.at = t;
      if (b.day !== day) {
        b.day = day;
        b.count = 0;
      }
      if (b.count >= perDay) return { ok: false, reason: 'day', retryAfter: toMidnight(t) };
      if (b.tokens < 1) return { ok: false, reason: 'minute', retryAfter: Math.max(1, Math.ceil(((1 - b.tokens) / perMinute) * 60)) };
      b.tokens -= 1;
      b.count += 1;
      return { ok: true };
    },
    size: () => keys.size,
  };
}

/** The upstream calls left today (UTC) for this instance.
 *  @param {{ cap: number, now?: () => number }} o */
export function createBudget({ cap, now = Date.now }) {
  let day = '';
  let used = 0;
  const roll = () => {
    const d = dayOf(now());
    if (d !== day) {
      day = d;
      used = 0;
    }
  };
  return {
    spend() {
      roll();
      if (used >= cap) return false;
      used += 1;
      return true;
    },
    used() {
      roll();
      return used;
    },
  };
}

/** Answers kept for ttl milliseconds, at most size of them; the one asked for longest ago goes first.
 *  @param {{ size: number, ttl: number, now?: () => number }} o */
export function createCache({ size, ttl, now = Date.now }) {
  const m = new Map();
  return {
    get(/** @type {string} */ k) {
      const e = m.get(k);
      if (!e) return null;
      m.delete(k);
      if (now() - e.at > ttl) return null;
      m.set(k, e);
      return e.value;
    },
    set(/** @type {string} */ k, /** @type {any} */ value) {
      m.delete(k);
      while (m.size >= size) m.delete(m.keys().next().value);
      m.set(k, { value, at: now() });
    },
    size: () => m.size,
  };
}

/** The key an IP is counted under: IPv4 as it is, IPv6 by its /64 (one household or phone gets one), an IPv4 written as
 *  IPv6 (::ffff:1.2.3.4) as IPv4. */
export function ipKey(/** @type {string} */ ip) {
  let s = String(ip ?? '').trim().toLowerCase().replace(/%.*$/, '');
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (mapped) s = mapped[1];
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) return s;
  if (s.includes(':') && /^[0-9a-f:]+$/.test(s)) {
    const halves = s.split('::');
    if (halves.length <= 2) {
      const head = halves[0] ? halves[0].split(':') : [];
      const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
      const fill = 8 - head.length - tail.length;
      if ((halves.length === 2 ? fill >= 1 : fill === 0) && [...head, ...tail].every((g) => /^[0-9a-f]{1,4}$/.test(g))) {
        const groups = [...head, ...Array(Math.max(0, fill)).fill('0'), ...tail].map((g) => parseInt(g, 16).toString(16));
        return `${groups.slice(0, 4).join(':')}::/64`;
      }
    }
  }
  return s.slice(0, 64) || 'unknown';
}
