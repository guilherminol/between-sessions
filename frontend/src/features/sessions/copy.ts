/** Pure copy helpers of the Sessões panel: PT-BR plurals through explicit one/other strings. */
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { type Mood } from './api';

export interface TriageCounts {
  citado: number;
  rola: number;
  nao_rolar: number;
}

export interface CounterCounts extends TriageCounts {
  undecided: number;
}

function count(n: number, one: string, other: string): string {
  return interpolate(n === 1 ? one : other, { n });
}

/** "3 citados · 1 rola · 2 não rolar" for a session card; states without notes are omitted. */
export function triageSummary(counts: TriageCounts): string {
  const { triage } = strings.sessions;
  return [
    counts.citado > 0 ? count(counts.citado, triage.citadoOne, triage.citadoOther) : null,
    counts.rola > 0 ? count(counts.rola, triage.rolaOne, triage.rolaOther) : null,
    counts.nao_rolar > 0 ? interpolate(triage.naoRolar, { n: counts.nao_rolar }) : null,
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

/** "1 citado · 2 sem decidir (rolam sozinhos)" for the live counter of the post-session flow. */
export function triageCounter(counts: CounterCounts): string {
  const undecided =
    counts.undecided > 0
      ? count(
          counts.undecided,
          strings.sessions.postSession.undecidedOne,
          strings.sessions.postSession.undecidedOther,
        )
      : null;
  return [triageSummary(counts), undecided].filter(Boolean).join(' · ');
}

/** "Sessão #7" from the module's template. */
export function sessionNumber(number: number): string {
  return interpolate(strings.sessions.sessionNumber, { n: number });
}

/** The PT-BR label of a mood code (the code is what the API stores). */
export function moodLabel(mood: Mood): string {
  return strings.sessions.mood[mood];
}
