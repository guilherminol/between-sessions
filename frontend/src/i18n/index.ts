import { ptBR, type PtBR } from './pt-BR';

export type Locale = 'pt-BR';

export type Strings = PtBR;

export const strings: Strings = ptBR;

/** Current locale (one language in Phase 1; the module structure allows more). */
export const locale: Locale = 'pt-BR';

export function getStrings(): Strings {
  return strings;
}
