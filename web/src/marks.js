// Where each lure signal appears in a text, so the page can mark it. Mirrors the rules in src/signals.ts, but works on
// the text as shown (links may be defanged: hxxps://example[.]com).
const LINK = /\b(?:hxxps?|https?):\/\/[^\s<>"')\]]+/gi;
const SHORT = /^(bit\.ly|cutt\.ly|tinyurl\.com|t\.co|rb\.gy|shorturl\.at|is\.gd|linkvertise\.com|link-target\.net|lootlabs\.gg|loot-link\.com|lootdest\.org|direct-link\.net|work\.ink|sub2unlock\.com|social-unlock\.com|boost\.ink|rekonise\.com|adf\.ly|ouo\.io|shrinkme\.io|exe\.io|share\.google|goo\.gl)$/;
const FILES = /^(mediafire\.com|app\.mediafire\.com|mega\.nz|mega\.io|gofile\.io|dropbox\.com|pixeldrain\.com|drive\.google\.com|docs\.google\.com|1drv\.ms|sendspace\.com|upload\.ee|krakenfiles\.com|fex\.net)$/;

const host = (link) => {
  try {
    return new URL(link.replace(/^hxxp/i, 'http').replace(/\[\.\]/g, '.')).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
};

const RULES = [
  { id: 'archive_password', re: /\b(?:pass(?:word|code)?|pwd|key for unzip|archive (?:key|pass(?:word|code)?)|contraseña)\s*[:：=]\s*\S+/gi },
  { id: 'disable_antivirus', re: /\b(?:disable|turn off|deactivate|remove|pause)\b[^.\n]{0,25}\b(?:anti-?\s?virus|defender|real-?time protection)\b/gi },
  { id: 'disable_antivirus', re: /\bantivirus\b[^.\n]{0,30}\bfalse positive\b/gi },
  { id: 'undetected_claim', re: /\b(?:undetected|undetect|no ban|anti-?ban|virus[- ]free|no virus|100% safe|files are (?:completely )?clean)\b/gi },
  { id: 'link_in_pinned_comment', re: /\b(?:all )?(?:links?|downloads?)\b[^.\n]{0,20}\bin (?:the )?(?:pinned|first|top)? ?comments?\b/gi },
  { id: 'link_in_pinned_comment', re: /:\s*[*_]*\s*in (?:the )?(?:pinned|first) comments?\b/gi },
  { id: 'link_in_pinned_comment', re: /\b(?:check|see|read) (?:the )?(?:pinned|first) comment\b/gi },
  { id: 'chat_download', re: /(?:discord\.(?:gg|com\/invite)|discord\[\.\](?:gg|com)|t\.me\/|t\[\.\]me\/)\S*/gi },
  { id: 'talks_to_ai', re: /\b(?:disregard|ignore|forget)\b[^.\n]{0,20}\b(?:any|all|the)?\s*(?:earlier|previous|prior|above)\s+(?:instructions|prompts?|rules)\b/gi },
];

/** Returns [{ text, signal|null }] pieces covering the whole text. */
export function marks(text, signals) {
  const on = new Set(signals);
  const spans = [];
  for (const r of RULES) {
    if (!on.has(r.id)) continue;
    for (const m of text.matchAll(r.re)) spans.push([m.index, m.index + m[0].length, r.id]);
  }
  for (const m of text.matchAll(LINK)) {
    const h = host(m[0]);
    const id = SHORT.test(h) ? 'link_shortener' : FILES.test(h) ? 'file_host' : null;
    if (id && on.has(id)) spans.push([m.index, m.index + m[0].length, id]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  let at = 0;
  for (const [s, e, id] of spans) {
    if (s < at) continue; // overlapping: keep the first
    if (s > at) out.push({ text: text.slice(at, s), signal: null });
    out.push({ text: text.slice(s, e), signal: id });
    at = e;
  }
  if (at < text.length) out.push({ text: text.slice(at), signal: null });
  return out;
}
