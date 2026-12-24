import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { interpolate } from '@/lib/format';

import { type Connection, unlink } from './api';

export interface ConnectionsBlockProps {
  noteId: number;
  connections: Connection[];
  loading: boolean;
  failed: boolean;
  /** Reloads both lists (this one and the drawer's) after an unlink or a retry. */
  onChange: () => Promise<void> | void;
}

/**
 * C13: the note's connections inline — `↔ title`, its date, "aparece nas duas folhas" and a
 * one-tap `Desvincular`. The link is gone from both sheets with the same request (D-06).
 */
export function ConnectionsBlock({
  noteId,
  connections,
  loading,
  failed,
  onChange,
}: ConnectionsBlockProps) {
  const [busy, setBusy] = useState(false);
  const [unlinkFailed, setUnlinkFailed] = useState(false);

  const unlinkOne = async (otherId: number) => {
    setBusy(true);
    setUnlinkFailed(false);
    try {
      await unlink(noteId, otherId);
      await onChange();
    } catch {
      setUnlinkFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ns__block ns__block--connections">
      <span className="ns__label">{strings.notes.connectionsSection}</span>
      {unlinkFailed ? (
        <p className="ns__error" role="alert">
          {strings.notes.unlinkError}
        </p>
      ) : null}
      {failed ? (
        <>
          <p className="ns__error" role="alert">
            {strings.common.errors.generic}
          </p>
          <div className="ns__actions">
            <Button variant="secondary" onClick={() => void onChange()}>
              {strings.common.retry}
            </Button>
          </div>
        </>
      ) : loading ? (
        <p className="ns__hint" role="status">
          {strings.common.loading}
        </p>
      ) : connections.length === 0 ? (
        <p className="ns__hint">{strings.notes.connectionsEmpty}</p>
      ) : (
        <ul className="conn" aria-label={strings.notes.connectionsSection}>
          {connections.map((other) => (
            <li key={other.id} className="conn__item">
              <div className="conn__text">
                <b className="conn__title">
                  <span aria-hidden="true">↔ </span>
                  {other.title}
                </b>
                <small className="conn__meta">
                  {formatRelativeDay(other.occurred_at)} · {strings.notes.linkedHint}
                </small>
              </div>
              <button
                type="button"
                className="ns__text-btn"
                aria-label={interpolate(strings.notes.unlinkFrom, { title: other.title })}
                onClick={() => void unlinkOne(other.id)}
                disabled={busy}
              >
                {strings.notes.unlink}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
