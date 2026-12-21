// The optional "Explain it to me" for plain (non-React) pages such as /check. React pages use Explain.jsx. The styles are
// explain.css: link it, or add it to the page's own stylesheet.
export { mountExplain } from './widget.js';
export { LISTS, FILE_INDICATORS, cleanFacts, videoFacts, fileFacts, fromCheckAnswers } from './facts.js';
export { requestExplanation, ENDPOINT } from './client.js';
export { COPY } from './copy.js';
