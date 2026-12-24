import { strings } from '@/i18n';

import { DrawerShell } from './DrawerShell';

export interface RawDrawerProps {
  /** The verbatim transcript; null for a typed note. */
  raw: string | null;
  onClose: () => void;
}

/** C16: the raw transcript, mono and read-only (`.vs-raw` from voice.css); never edited here. */
export function RawDrawer({ raw, onClose }: RawDrawerProps) {
  return (
    <DrawerShell title={strings.notes.rawTitle} onClose={onClose} className="ns-drawer--raw">
      <div className="vs-raw ns-raw">
        <strong>{strings.notes.rawHeading}</strong>
        <p>{raw ? raw : strings.notes.rawNone}</p>
      </div>
    </DrawerShell>
  );
}
