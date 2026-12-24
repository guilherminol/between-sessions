import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { strings } from '@/i18n';

import { STATUS_ORDER, type NoteStatus } from './api';

export interface StatusMenuProps {
  value: NoteStatus;
  onChange: (next: NoteStatus) => void;
}

/**
 * C9: the status pill (`aria-haspopup="menu"`) opening a `role="menu"` with the four
 * `menuitemradio` options. The choice applies at once through `onChange`; Escape closes the menu
 * and keeps focus on the pill (APG menu-button: arrows move, Enter applies, Tab leaves).
 */
export function StatusMenu({ value, onChange }: StatusMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = (focusPill: boolean) => {
    setOpen(false);
    if (focusPill) pillRef.current?.focus();
  };

  // Opening moves focus to the checked option (the menu itself is no tab stop).
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [open]);

  const choose = (next: NoteStatus) => {
    close(true);
    if (next !== value) onChange(next);
  };

  const onMenuKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
    );
    const index = items.findIndex((item) => item === document.activeElement);
    const last = items.length - 1;
    let target: number;
    switch (event.key) {
      case 'ArrowDown':
        target = index < 0 || index >= last ? 0 : index + 1;
        break;
      case 'ArrowUp':
        target = index <= 0 ? last : index - 1;
        break;
      case 'Home':
        target = 0;
        break;
      case 'End':
        target = last;
        break;
      case 'Escape':
        // The menu is a nested surface: the sheet's own Escape handler must not see this key.
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      case 'Tab':
        close(false);
        return;
      default:
        return;
    }
    event.preventDefault();
    items[target]?.focus();
  };

  return (
    <div className="ns-status" ref={wrapRef}>
      <button
        type="button"
        className="pill"
        data-status={value}
        ref={pillRef}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close(true) : setOpen(true))}
      >
        {strings.notes.status[value]}
        <span className="pill__caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div
          className="menu"
          role="menu"
          id={menuId}
          aria-label={strings.notes.statusLabel}
          ref={menuRef}
          onKeyDown={onMenuKey}
          onBlur={(event) => {
            if (!wrapRef.current?.contains(event.relatedTarget)) close(false);
          }}
        >
          {STATUS_ORDER.map((status) => (
            <button
              key={status}
              type="button"
              role="menuitemradio"
              className="menu__item"
              data-status={status}
              aria-checked={status === value}
              tabIndex={-1}
              onClick={() => choose(status)}
            >
              {strings.notes.status[status]}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
