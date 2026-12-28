/**
 * The erase gate of C13 (`Apagar tudo`): the exact word and nothing else — no trim, no case
 * folding, no extra character (T-05-19; the server checks the same word, PRV-02). A plain module,
 * not a component file, so Fast Refresh keeps `EraseDialog.tsx` component-only.
 */
import { strings } from '@/i18n';

export function isEraseWord(value: string): boolean {
  return value === strings.privacy.eraseWord;
}
