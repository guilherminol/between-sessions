/** The single PT-BR resource: every user-facing string lives here (D-07). */
import auth from './pt-BR/auth';
import common from './pt-BR/common';
import inbox from './pt-BR/inbox';
import notes from './pt-BR/notes';
import sessions from './pt-BR/sessions';
import settings from './pt-BR/settings';
import shell from './pt-BR/shell';
import voice from './pt-BR/voice';
import ai from './pt-BR/ai';
import share from './pt-BR/share';
import privacy from './pt-BR/privacy';

export const ptBR = {
  common,
  shell,
  inbox,
  notes,
  auth,
  sessions,
  settings,
  voice,
  ai,
  share,
  privacy,
} as const;

export type PtBR = typeof ptBR;
