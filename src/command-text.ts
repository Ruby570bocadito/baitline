// What src/command.ts found, said in words a 13-year-old understands: one short sentence for each thing a command does,
// in English and Spanish. {0} and {1} are filled from a step's arguments: a disarmed host ("example[.]com") or the name
// of a well-known program, never any other text. Used by the extension's warning; nothing here reads a text.

import type { Step, StepId } from './command.ts';

export type TextLang = 'en' | 'es';

export const COMMAND_TEXT: Readonly<Record<StepId, Readonly<Record<TextLang, string>>>> = {
  // What it brings in and runs.
  download_run: {
    en: 'It downloads a program from {0} and runs it straight away.',
    es: 'Descarga un programa de {0} y lo ejecuta al momento.',
  },
  download_run_unseen: {
    en: 'It downloads a program and runs it straight away, without showing where it comes from.',
    es: 'Descarga un programa y lo ejecuta al momento, sin enseñar de dónde sale.',
  },
  download: { en: 'It downloads something from {0}.', es: 'Descarga algo de {0}.' },
  tool_download: {
    en: 'It uses a Windows tool made for something else to download a file from {0}.',
    es: 'Usa una herramienta de Windows que es para otra cosa y descarga un archivo de {0}.',
  },
  run_page: {
    en: 'It makes Windows open a page from {0} as if it were a program.',
    es: 'Hace que Windows abra una página de {0} como si fuera un programa.',
  },
  run_remote: { en: 'It makes Windows run a program straight from {0}.', es: 'Hace que Windows ejecute un programa directamente desde {0}.' },
  install_remote: { en: 'It installs a program from {0}.', es: 'Instala un programa de {0}.' },
  run_code: { en: 'It runs code hidden inside the command itself.', es: 'Ejecuta código escondido dentro del propio comando.' },

  // The instruction to paste one.
  paste_run: {
    en: 'It asks you to paste a command into Windows’ Run box (Win + R), which runs whatever you paste.',
    es: 'Te pide que pegues un comando en la ventana Ejecutar de Windows (Win + R), que ejecuta lo que pegues.',
  },
  paste_terminal: {
    en: 'It asks you to paste a command into {0}, which runs whatever you paste.',
    es: 'Te pide que pegues un comando en {0}, que ejecuta lo que pegues.',
  },

  // How it hides, and what it switches off.
  disguised: { en: 'The real command is disguised so you can’t read it.', es: 'El comando de verdad va disfrazado para que no puedas leerlo.' },
  hidden_window: { en: 'It hides its window so you don’t see it.', es: 'Esconde su ventana para que no la veas.' },
  antivirus_off: { en: 'It turns off your antivirus, or tells it where not to look.', es: 'Apaga el antivirus o le dice dónde no mirar.' },
  skip_checks: { en: 'It turns off the check that stops unknown scripts.', es: 'Quita la comprobación que frena los scripts desconocidos.' },
  admin: {
    en: 'It asks for administrator rights, so it can change anything on the computer.',
    es: 'Pide permisos de administrador, con los que puede cambiar cualquier cosa del ordenador.',
  },
  silent: { en: 'It installs without asking you anything.', es: 'Se instala sin preguntarte nada.' },
  no_profile: { en: 'It skips your own PowerShell settings.', es: 'Se salta tus propios ajustes de PowerShell.' },

  // Commands of well-known tools: what they do, truthfully, with no promise that the result is safe.
  known_installer: {
    en: 'It is the official installer of {0}: it downloads it from {1} and runs it.',
    es: 'Es el instalador oficial de {0}: lo descarga de {1} y lo ejecuta.',
  },
  known_package: {
    en: 'It installs a package with {0}. Anyone can publish one, so check its name letter by letter.',
    es: 'Instala un paquete con {0}. Cualquiera puede publicar uno: comprueba su nombre letra a letra.',
  },
  known_clone: {
    en: 'It copies a code project from {0} to your computer, without running it.',
    es: 'Copia un proyecto de código de {0} a tu ordenador, sin ejecutarlo.',
  },
};

/** A step in words, in one of the two languages. */
export const stepText = (step: Step, lang: TextLang): string => COMMAND_TEXT[step.id][lang].replace(/\{(\d)\}/g, (_, n) => step.args[Number(n)] ?? '');
