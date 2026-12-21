// The small comparison that picked the model of /api/explain: the same 8 fixed sets of facts on each model, with the
// prompt, the settings and the checks of api/explain.js. LIVE: it calls Meta's Model API and costs money (16 short calls
// with the defaults), so it is not part of npm test. It prints, per answer, the time, the tokens, the cost and the checks,
// then every text; --json writes all of it to a file.
//
//   PowerShell:  $env:MODEL_API_KEY = [Environment]::GetEnvironmentVariable('MODEL_API_KEY','User'); node dev/explain-compare.mjs
//   options:     --models muse-ember-1.1,muse-spark-1.3   --cases 1,6   --json <file>
//
// The key is read from the environment and only ever goes into the request's Authorization header: never printed.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITS, MODELS, buildPrompt, callModel, parseOutput, validateFacts } from '../api/explain.js';

/** USD per million tokens, from dev.meta.ai/docs/pricing-rate-limits (December 2026). Reasoning tokens are output. */
const PRICES = {
  'muse-ember-1.1': { input: 0.07, cached: 0.002, output: 0.35 },
  'muse-spark-1.3': { input: 1.25, cached: 0.15, output: 4.25 },
  'muse-wonder-1.0': { input: 4, cached: 0.2, output: 20 },
};

export const CASES = [
  { name: 'EN video, lure, 13-17', facts: { lang: 'en', context: 'video', ageBand: '13to17', signals: ['archive_password', 'disable_antivirus', 'file_host'], offersDownload: true } },
  { name: 'ES video, lure, under 13', facts: { lang: 'es', context: 'video', ageBand: 'under13', signals: ['link_shortener', 'undetected_claim', 'link_in_pinned_comment'], offersDownload: true } },
  { name: 'EN video, no download offered, adult', facts: { lang: 'en', context: 'video', ageBand: 'adult', signals: ['undetected_claim', 'talks_to_ai'], offersDownload: false } },
  { name: 'ES video, one sign, 13-17', facts: { lang: 'es', context: 'video', ageBand: '13to17', signals: ['chat_download'], offersDownload: true } },
  { name: 'EN video, no sign, 13-17', facts: { lang: 'en', context: 'video', ageBand: '13to17', signals: [], offersDownload: false } },
  {
    name: 'ES file, ran it, family PC, 13-17',
    facts: { lang: 'es', context: 'file', ageBand: '13to17', signals: [], fileIndicators: ['program', 'packed', 'unsigned', 'indicators', 'discord-token', 'login-data', 'discord-webhook'], ranIt: 'yes', device: 'family', accounts: ['discord', 'roblox', 'google', 'cards'], since: 'hours' },
  },
  { name: 'EN file, not run, locked ZIP, under 13', facts: { lang: 'en', context: 'file', ageBand: 'under13', signals: ['archive_password'], fileIndicators: ['locked', 'program-inside'], ranIt: 'no', device: 'own' } },
  { name: 'ES file, not sure, school PC, adult', facts: { lang: 'es', context: 'file', ageBand: 'adult', signals: [], fileIndicators: ['double-ext', 'program', 'inflated'], ranIt: 'unsure', device: 'school', accounts: ['steam', 'email'], since: 'days' } },
];

const words = (s) => (s.match(/[\p{L}\p{N}’'-]+/gu) ?? []).length;
const ES_WORDS = /(?:^|[^\p{L}])(?:el|la|los|las|de|que|y|no|es|en|tu|tus|un|una|para|con|por)(?![\p{L}])/giu;
const EN_WORDS = /\b(?:the|and|of|to|is|you|your|a|it|this|that|for|with|on)\b/gi;
const language = (s) => ((s.match(ES_WORDS) ?? []).length > (s.match(EN_WORDS) ?? []).length ? 'es' : 'en');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const key = process.env.MODEL_API_KEY ?? '';
  if (!key) {
    console.error('MODEL_API_KEY is not set in this shell. In PowerShell: $env:MODEL_API_KEY = [Environment]::GetEnvironmentVariable(\'MODEL_API_KEY\',\'User\')');
    process.exit(1);
  }
  const models = arg('models', 'muse-ember-1.1,muse-spark-1.3').split(',').filter((m) => MODELS.includes(m));
  const only = arg('cases', '').split(',').filter(Boolean).map(Number);
  const cases = CASES.map((c, i) => ({ ...c, n: i + 1 })).filter((c) => !only.length || only.includes(c.n));
  const rows = [];
  for (const c of cases) {
    const facts = /** @type {any} */ (validateFacts(c.facts)).facts;
    const prompt = buildPrompt(facts);
    for (const model of models) {
      const out = await callModel({ prompt, lang: facts.lang, model, key });
      const row = { case: c.n, name: c.name, model, ms: out.ms, ok: out.ok, error: out.ok ? null : `${out.error} ${out.upstream || ''} ${out.code ?? ''}`.trim() };
      if (out.ok) {
        const p = PRICES[model];
        const u = out.usage;
        const cost = ((u.prompt - u.cached) * p.input + u.cached * p.cached + u.completion * p.output) / 1e6;
        const parsed = parseOutput(out.text, facts);
        const body = parsed.ok ? parsed.paragraphs.join(' ') : '';
        const ran = facts.ranIt === 'yes' || facts.ranIt === 'unsure';
        Object.assign(row, {
          tokens: u,
          cost,
          accepted: parsed.ok ? 'yes' : `no (${parsed.reason})`,
          words: parsed.ok ? words(body) : null,
          steps: parsed.ok ? parsed.steps.length : null,
          language: language(out.text) === facts.lang ? 'ok' : 'WRONG',
          incibe: facts.lang === 'es' && ran ? (/(?:^|\D)017(?:\D|$)/.test(out.text) ? 'model' : 'added') : '-',
          text: out.text,
        });
      }
      rows.push(row);
      console.log(
        `${String(c.n).padStart(2)} ${model.padEnd(15)} ${out.ok ? 'ok ' : 'ERR'} ${String(out.ms).padStart(6)} ms` +
          (out.ok
            ? `  in ${row.tokens.prompt} (cached ${row.tokens.cached})  out ${row.tokens.completion} (reasoning ${row.tokens.reasoning})  $${row.cost.toFixed(6)}  ${row.words} words  ${row.steps} steps  lang ${row.language}  017 ${row.incibe}  accepted ${row.accepted}`
            : `  ${row.error}`),
      );
    }
  }
  console.log('\n--- texts ---');
  for (const r of rows) if (r.text) console.log(`\n[${r.case} · ${r.model} · ${r.name}]\n${r.text}`);
  console.log('\n--- per model ---');
  for (const model of models) {
    const mine = rows.filter((r) => r.model === model && r.ok);
    const ms = mine.map((r) => r.ms).sort((a, b) => a - b);
    const sum = (f) => mine.reduce((a, r) => a + f(r), 0);
    console.log(
      `${model}: ${mine.length}/${rows.filter((r) => r.model === model).length} answered, median ${ms[Math.floor(ms.length / 2)] ?? '-'} ms, max ${ms.at(-1) ?? '-'} ms, ` +
        `mean cost $${(sum((r) => r.cost) / Math.max(1, mine.length)).toFixed(6)} a call, mean ${Math.round(sum((r) => r.words ?? 0) / Math.max(1, mine.length))} words, ` +
        `accepted ${mine.filter((r) => r.accepted === 'yes').length}, wrong language ${mine.filter((r) => r.language !== 'ok').length}, max_completion_tokens ${LIMITS.maxCompletionTokens}`,
    );
  }
  const file = arg('json', '');
  if (file) writeFileSync(file, JSON.stringify(rows, null, 2));
}
