// Reads a pasted command piece by piece, for people who do not know what a command is. A small, local reader for the
// lab: it knows the words that fake downloads use (hide the window, download, run) and says what each one does. It never
// runs or opens anything, and it never says that a command is safe.
const PIECES = [
  { id: 'shell', re: /\b(?:powershell|pwsh)(?:\.exe)?\b/gi, en: 'opens Windows’ command tool', es: 'abre la herramienta de comandos de Windows' },
  { id: 'hidden', re: /(?<=\s)[-/](?:w|win|window|windowstyle)\s+(?:h|hidden|1)\b/gi, en: 'no window, so you never see it run', es: 'sin ventana, para que no veas que se ejecuta' },
  { id: 'policy', re: /(?<=\s)[-/](?:ep|exec|executionpolicy)\s+(?:bypass|unrestricted)\b/gi, en: 'skips Windows’ rule about unknown scripts', es: 'se salta la norma de Windows sobre scripts desconocidos' },
  { id: 'coded', re: /(?<=\s)[-/](?:e|ec|enc|encodedcommand)\s+[A-Za-z0-9+/=]{12,}/gi, en: 'the real order is disguised, so you can’t read it', es: 'la orden de verdad va disfrazada, para que no puedas leerla' },
  { id: 'get', re: /\b(?:irm|iwr|invoke-restmethod|invoke-webrequest|curl|wget|start-bitstransfer|bitsadmin|certutil|downloadstring|downloadfile)\b/gi, en: 'downloads something from the internet', es: 'descarga algo de internet' },
  { id: 'run', re: /\b(?:iex|invoke-expression)\b|(?<=\|\s*)(?:bash|sh|zsh)\b/gi, en: 'runs it, without asking', es: 'lo ejecuta, sin preguntar' },
  { id: 'open', re: /\b(?:mshta|rundll32|regsvr32|msiexec|osascript)\b/gi, en: 'opens a program straight from an address or a file', es: 'abre un programa directamente desde una dirección o un archivo' },
];
/** The pieces of a command in the text, or null when it does not look like one. */
export function readCommand(text) {
  const found = [];
  for (const p of PIECES) {
    for (const m of text.matchAll(p.re)) found.push({ id: p.id, start: m.index, end: m.index + m[0].length, code: m[0], say: { en: p.en, es: p.es } });
  }
  const ids = new Set(found.map((f) => f.id));
  const tool = ids.has('shell') || ids.has('run') || ids.has('open');
  if (!tool || ids.size < 2) return null;
  found.sort((a, b) => a.start - b.start);
  const seen = new Set();
  return { marks: found, pieces: found.filter((f) => !seen.has(f.id) && seen.add(f.id)) };
}
