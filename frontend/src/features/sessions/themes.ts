/**
 * Pure helpers of the Pauta-by-theme view (Phase 4, plan 04-04): the client-side check that a
 * theme answer describes the agenda it was asked for, and the count copy of a group. Nothing
 * here touches a note — the grouping is view state only (D-04).
 */
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

/** One theme as the backend answers it (`POST /api/ai/agenda/themes`): a short title and its items. */
export interface ThemeGroup {
  title: string;
  note_ids: ReadonlyArray<number>;
}

/**
 * True when `groups` places every id of `ids` in exactly one group and nothing else: an item
 * left out, shown twice or foreign to the agenda makes it false (AIS-04: a wrong grouping never
 * reaches the patient as fact). An empty agenda is partitioned by no groups at all. Accepts any
 * group shape that carries `note_ids`.
 */
export function isPartition<G extends { note_ids: ReadonlyArray<number> }>(
  groups: ReadonlyArray<G>,
  ids: ReadonlyArray<number>,
): boolean {
  const expected = new Set(ids);
  const seen = new Set<number>();
  for (const group of groups) {
    for (const id of group.note_ids) {
      if (!expected.has(id) || seen.has(id)) return false;
      seen.add(id);
    }
  }
  return seen.size === expected.size;
}

/** `{n} nota` / `{n} notas` — the count shown next to a theme title. */
export function themeCount(n: number): string {
  const s = strings.sessions;
  return interpolate(n === 1 ? s.themeCountOne : s.themeCountOther, { n });
}
