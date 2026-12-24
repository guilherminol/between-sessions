import { useCallback, useRef, useState } from 'react';

/** Which note the sheet shows and where focus goes back when it closes (plan 03-05). */
export interface OpenNote {
  /** The server id of the open note; null while the sheet is closed. */
  id: number | null;
  /** Opens a note; `opener` (the card or item that was tapped) gets the focus back on close. */
  open: (id: number, opener?: HTMLElement | null) => void;
  close: () => void;
}

export function useOpenNote(): OpenNote {
  const [id, setId] = useState<number | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  const open = useCallback((nextId: number, opener?: HTMLElement | null) => {
    openerRef.current = opener ?? null;
    setId(nextId);
  }, []);
  const close = useCallback(() => {
    setId(null);
    openerRef.current?.focus();
    openerRef.current = null;
  }, []);

  return { id, open, close };
}
