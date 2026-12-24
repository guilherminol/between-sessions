import { useEffect, useId, useRef, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/Button';

export interface ConfirmBlockProps {
  /** Heading of the alertdialog (its accessible name): the action, e.g. `Excluir nota`. */
  title: string;
  /** The sentence that names the consequence. */
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** A request is in flight: both buttons wait and Escape is ignored. */
  busy?: boolean;
  /** Copy shown with `role="alert"` when the request failed. */
  error?: string;
}

/**
 * Inline `role="alertdialog"` confirmation (Accessibility Contract): labelled by its title,
 * described by the body, focus lands on the safe action, Escape cancels and never reaches the
 * sheet behind it.
 */
export function ConfirmBlock({
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  error,
}: ConfirmBlockProps) {
  const titleId = useId();
  const bodyId = useId();
  const errorId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    rootRef.current?.querySelector<HTMLButtonElement>('.ns-confirm__cancel')?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || busy) return;
    // Nested surface: the sheet's own Escape handler must not see this key.
    event.preventDefault();
    event.stopPropagation();
    onCancel();
  };

  return (
    <div
      className="ns-confirm"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={error ? `${bodyId} ${errorId}` : bodyId}
      aria-busy={busy || undefined}
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <p className="ns-confirm__title" id={titleId}>
        {title}
      </p>
      <p className="ns-confirm__body" id={bodyId}>
        {body}
      </p>
      {error ? (
        <p className="ns__error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
      <div className="ns-confirm__row">
        <Button
          variant="secondary"
          className="ns-confirm__cancel"
          onClick={onCancel}
          disabled={busy}
        >
          {cancelLabel}
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
