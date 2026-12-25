import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

import { strings } from '@/i18n';

/** Same selector as voice's `useFocusTrap`; the Tab-wrap tests keep the two in step. */
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface DrawerShellProps {
  /** Heading: also the dialog's accessible name. */
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  /** While a drawer request is in flight: Fechar and Escape stay inert (Phase 4 polish). */
  closeDisabled?: boolean;
}

/**
 * Sketch 002 A bottom sheet over the note sheet (`.vs-root` / `.vs-backdrop` / `.vs-sheet` from
 * voice.css), shared by the two drawers. It nests inside the sheet's focus trap: the trap still
 * moves Tab between the drawer's controls, while this shell moves focus in on mount, returns it
 * to the opener on close, wraps Tab at its own ends and handles Escape and the backdrop itself —
 * the key never reaches the sheet behind, and no second document-level trap fights the first.
 */
export function DrawerShell({
  title,
  onClose,
  children,
  className,
  closeDisabled = false,
}: DrawerShellProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const headingId = useId();

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    sheetRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => previous?.focus?.();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!closeDisabled) onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (items.length === 0) return;
    const index = items.findIndex((item) => item === document.activeElement);
    const leaving = event.shiftKey ? index <= 0 : index === -1 || index === items.length - 1;
    if (!leaving) return;
    // At the ends the sheet's trap would wrap into the covered sheet: wrap inside instead.
    event.preventDefault();
    event.stopPropagation();
    (event.shiftKey ? items[items.length - 1] : items[0])?.focus();
  };

  return (
    <div className="vs-root ns-drawer-root">
      <div
        className="vs-backdrop"
        aria-hidden="true"
        onClick={closeDisabled ? undefined : onClose}
      />
      <div
        className={['vs-sheet', 'ns-drawer', className].filter(Boolean).join(' ')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        ref={sheetRef}
        onKeyDown={onKeyDown}
      >
        <div className="vs-handle" aria-hidden="true" />
        <div className="vs-head">
          <h3 className="vs-heading" id={headingId}>
            {title}
          </h3>
          <button
            type="button"
            className="vs-text-btn vs-text-btn--muted"
            onClick={onClose}
            disabled={closeDisabled}
          >
            {strings.notes.close}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
