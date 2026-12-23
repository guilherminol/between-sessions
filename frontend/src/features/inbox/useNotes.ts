import { useCallback, useEffect, useState } from 'react';

import { listNotes, type Note } from './api';

export interface UseNotesResult {
  notes: Note[];
  loading: boolean;
  error: 'network' | 'generic' | null;
  refresh: () => Promise<void>;
  addNote: (note: Note) => void;
}

export function classifyError(err: unknown): 'network' | 'generic' {
  return err instanceof Error && err.message === 'network error' ? 'network' : 'generic';
}

export function useNotes(): UseNotesResult {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<'network' | 'generic' | null>(null);

  const load = useCallback((): Promise<Note[]> => listNotes(), []);

  useEffect(() => {
    let active = true;
    load()
      .then((list) => {
        if (!active) return;
        setNotes(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(classifyError(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);

  const refresh = useCallback(async () => {
    try {
      const list = await load();
      setNotes(list);
      setError(null);
    } catch (err) {
      setError(classifyError(err));
    }
  }, [load]);

  const addNote = useCallback((note: Note) => {
    setNotes((prev) => [note, ...prev]);
  }, []);

  return { notes, loading, error, refresh, addNote };
}
