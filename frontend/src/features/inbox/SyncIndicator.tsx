import { strings } from '@/i18n';

export type SyncState = 'local' | 'syncing';

/** Per-card chip: `no celular` while queued, `sincronizando…` while in flight, nothing once synced. */
export function SyncIndicator({ state }: { state: SyncState }) {
  return (
    <span className="tag-warm tag-sync" data-state={state}>
      {state === 'syncing' ? strings.inbox.chipSyncing : strings.inbox.chipLocal}
    </span>
  );
}
