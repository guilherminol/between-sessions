export const TAG_LIMIT = 10;
export const TAG_MAX_CHARS = 40;

export interface ReviewTag {
  id: number | null;
  name: string;
  kind: 'emotion' | 'trigger' | 'custom';
  usage_count?: number;
}

export type TagError = 'limitCount' | 'limitLength' | null;

export function normalizeTag(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Mirrors the server limits (plan 02-01): ≤ 10 tags, 1–40 code points each. */
export function validateTag(raw: string, selected: string[]): TagError {
  const name = raw.trim();
  if (!name) return null;
  if (Array.from(name).length > TAG_MAX_CHARS) return 'limitLength';
  if (
    !selected.some((s) => normalizeTag(s) === normalizeTag(name)) &&
    selected.length >= TAG_LIMIT
  ) {
    return 'limitCount';
  }
  return null;
}
