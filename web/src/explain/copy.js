// Every visible word of the optional explanation (widget.js), in English and Spanish.
export const COPY = {
  en: {
    ageLabel: 'Explain it for',
    ages: { under13: 'Under 13', '13to17': '13 to 17', adult: 'An adult' },
    button: 'Explain it to me',
    busy: 'Writing…',
    note: {
      video: 'Optional. Only the signs Baitline found, who it is for and the language go to Meta’s AI: never the title or the description.',
      file: 'Optional. Only the signs Baitline found, who it is for and the language go to Meta’s AI: never the file or its name.',
      fileAnswers: 'Optional. Only the signs Baitline found, your answers, who it is for and the language go to Meta’s AI: never the file or its name.',
    },
    privacy: 'What is sent',
    writing: 'Writing an explanation…',
    outLabel: 'Explanation',
    by: 'Written by an AI model (Meta Muse) from the signs Baitline found. The decision comes from Baitline’s rules, not from the AI.',
    errors: {
      disabled: 'The AI explanation is switched off right now. The signs above still stand.',
      rate: 'That was a lot of explanations in a minute. Try again in a moment.',
      daily: 'That is all the explanations for today. Try again tomorrow.',
      busy: 'The AI is busy right now. Try again later: the signs above still stand.',
      generic: 'The explanation could not be written right now. The signs above still stand.',
    },
  },
  es: {
    ageLabel: 'Explícalo para',
    ages: { under13: 'Menos de 13', '13to17': 'De 13 a 17', adult: 'Una persona adulta' },
    button: 'Explícamelo',
    busy: 'Escribiendo…',
    note: {
      video: 'Opcional. A la IA de Meta solo van las señales que encontró Baitline, para quién es y el idioma: nunca el título ni la descripción.',
      file: 'Opcional. A la IA de Meta solo van las señales que encontró Baitline, para quién es y el idioma: nunca el archivo ni su nombre.',
      fileAnswers: 'Opcional. A la IA de Meta solo van las señales que encontró Baitline, tus respuestas, para quién es y el idioma: nunca el archivo ni su nombre.',
    },
    privacy: 'Qué se envía',
    writing: 'Escribiendo una explicación…',
    outLabel: 'Explicación',
    by: 'Escrito por un modelo de IA (Meta Muse) a partir de las señales que encontró Baitline. La decisión es de las reglas de Baitline, no de la IA.',
    errors: {
      disabled: 'La explicación con IA está desactivada ahora mismo. Las señales de arriba siguen valiendo.',
      rate: 'Demasiadas explicaciones en un minuto. Prueba otra vez dentro de un momento.',
      daily: 'Ya no quedan explicaciones por hoy. Prueba mañana.',
      busy: 'La IA está ocupada ahora mismo. Prueba más tarde: las señales de arriba siguen valiendo.',
      generic: 'Ahora mismo no se ha podido escribir la explicación. Las señales de arriba siguen valiendo.',
    },
  },
};

/** Which message an error code of /api/explain (or of the request itself) shows. */
export const ERROR_MESSAGE = /** @type {Record<string, 'disabled' | 'rate' | 'daily' | 'busy'>} */ ({
  disabled: 'disabled',
  'rate-limited': 'rate',
  'daily-limit': 'daily',
  busy: 'busy',
});
