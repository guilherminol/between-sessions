import { DRAFT_KEY, type Draft, openLocalDB } from './idb';

let timer: ReturnType<typeof setTimeout> | null = null;

/** Debounced autosave; whitespace-only drafts are discarded. */
export function saveDraft(body: string): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = null;
    const db = await openLocalDB();
    if (body.trim()) {
      const draft: Draft = { body, updatedAt: Date.now() };
      await db.put('draft', draft, DRAFT_KEY);
    } else {
      await db.delete('draft', DRAFT_KEY);
    }
  }, 400);
}

export async function readDraft(): Promise<Draft | undefined> {
  const db = await openLocalDB();
  return db.get('draft', DRAFT_KEY);
}

export async function clearDraft(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const db = await openLocalDB();
  await db.delete('draft', DRAFT_KEY);
}
