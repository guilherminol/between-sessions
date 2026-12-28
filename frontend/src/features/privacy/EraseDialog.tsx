/**
 * C13 · Apagar todos os meus dados? (Sketch 009, D-06, PRV-02): the inline alertdialog of the
 * Privacidade e dados card. It lists what goes (with the summary counts), what stays — the login
 * and the passkeys — and that it cannot be undone. `Cancelar` is focused on open and Escape
 * cancels; `Apagar tudo` enables only when the field holds exactly `APAGAR` (T-05-19).
 *
 * The order on confirm is the contract (D-06, T-05-20): the server first (`eraseAll`, 204), then
 * the device (`clearLocalData` over every IndexedDB store), then a full reload to `/` so every
 * in-memory store restarts empty. A server or local failure keeps the dialog with the error
 * sentence and touches nothing else.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { clearLocalData } from '@/features/inbox/idb';
import { eraseAll, type DataSummary } from '@/features/privacy/api';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { isEraseWord } from './eraseWord';
import './privacy.css';

const s = strings.privacy;

export interface EraseDialogProps {
  /** `GET /api/data`: the counts the dialog shows (what goes). */
  summary: DataSummary;
  /** `Cancelar` / Escape: the page unmounts the dialog, nothing was erased. */
  onCancel: () => void;
  /** The device is clean and the reload is about to happen (optional). */
  onErased?: () => void;
}

export function EraseDialog({ summary, onCancel, onErased }: EraseDialogProps) {
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const titleId = useId();
  const bodyId = useId();
  const errorId = useId();
  const inputId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // The safe action is focused on open; focus returns to the opener (the erase button) on unmount.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLButtonElement>('.ai-card__cancel')?.focus();
    return () => opener?.focus?.();
  }, []);

  const ready = isEraseWord(word);

  const cancel = () => {
    if (busy) return;
    onCancel();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || busy) return;
    event.preventDefault();
    cancel();
  };

  const confirmErase = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await eraseAll(word);
    } catch {
      setBusy(false);
      setFailed(true);
      setWord('');
      inputRef.current?.focus();
      return;
    }
    // The server answered 204: only now the device follows (never before — D-06).
    try {
      await clearLocalData();
    } catch {
      setBusy(false);
      setFailed(true);
      setWord('');
      inputRef.current?.focus();
      return;
    }
    onErased?.();
    window.location.assign('/');
  };

  return (
    <div
      className="ai-card__confirm confirm--erase"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={failed ? `${bodyId} ${errorId}` : bodyId}
      aria-busy={busy || undefined}
      onKeyDown={onKeyDown}
      ref={dialogRef}
    >
      <p className="ai-card__confirm-title" id={titleId}>
        {s.eraseDialogTitle}
      </p>
      <div className="priv__erase-body" id={bodyId}>
        <p>{s.eraseDialogBody}</p>
        <p className="priv__erase-counts">
          {interpolate(s.eraseCounts, {
            notes: summary.notes,
            audio: summary.audio_files,
            links: summary.active_links,
          })}
        </p>
        <p>{s.eraseKeeps}</p>
        <p>{s.eraseNoUndo}</p>
      </div>
      <label className="priv__erase-label" htmlFor={inputId}>
        {s.eraseFieldLabel}
      </label>
      <input
        id={inputId}
        ref={inputRef}
        className="priv__erase-input"
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={word}
        onChange={(event) => setWord(event.target.value)}
        disabled={busy}
      />
      {failed ? (
        <p className="ai-card__error" id={errorId} role="alert">
          {s.eraseError}
        </p>
      ) : null}
      <div className="ai-card__confirm-row">
        <Button variant="secondary" className="ai-card__cancel" onClick={cancel} disabled={busy}>
          {strings.common.cancel}
        </Button>
        <Button
          variant="danger"
          onClick={() => void confirmErase()}
          disabled={!ready || busy}
          aria-busy={busy || undefined}
        >
          {busy ? s.eraseBusy : s.eraseConfirm}
        </Button>
      </div>
    </div>
  );
}
