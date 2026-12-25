import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';

import { DrawerShell } from './DrawerShell';

export interface OriginalDrawerProps {
  /** The typed note's body as it was before its first AI accept (`original_body`, immutable). */
  original: string;
  onClose: () => void;
  /**
   * `Restaurar original`: the sheet PATCHes the note with `body = original` (the snapshot stays);
   * throws on failure so the drawer keeps itself open with the save copy.
   */
  onRestore: () => Promise<void>;
}

/**
 * Phase 4 polish (owner, after the Phase 4 phone check): the `Texto original` drawer of a typed
 * note, the sibling of `Texto bruto` (C16) — same shell, same read-only block. It shows the text
 * the note had before the first AI suggestion was accepted and offers `Restaurar original`,
 * which only changes `body`; the original itself is never edited here.
 */
export function OriginalDrawer({ original, onClose, onRestore }: OriginalDrawerProps) {
  const [restoring, setRestoring] = useState(false);
  const [failed, setFailed] = useState(false);
  const n = strings.notes;

  const restore = async () => {
    if (restoring) return;
    setRestoring(true);
    setFailed(false);
    try {
      await onRestore();
      onClose();
    } catch {
      setFailed(true); // the drawer stays open: nothing is lost
    } finally {
      setRestoring(false);
    }
  };

  return (
    <DrawerShell
      title={n.originalTitle}
      onClose={onClose}
      className="ns-drawer--original"
      closeDisabled={restoring}
    >
      <div className="vs-raw ns-raw">
        <strong>{n.originalHeading}</strong>
        <p>{original}</p>
      </div>
      <p className="ns__hint">{n.originalHint}</p>
      {failed ? (
        <p className="ns__error" role="alert">
          {n.saveError}
        </p>
      ) : null}
      <div className="ns__actions ns__actions--start ns__original-actions">
        <Button
          variant="secondary"
          className="ns__original-btn"
          onClick={() => void restore()}
          disabled={restoring}
          aria-busy={restoring}
        >
          {restoring ? n.saving : n.originalRestore}
        </Button>
      </div>
    </DrawerShell>
  );
}
