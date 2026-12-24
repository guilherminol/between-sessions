import { useCallback, useEffect, useState } from 'react';

import { ApiError } from '@/lib/api';

import {
  type Connection,
  type Note,
  type NoteUpdate,
  deleteNote,
  getNote,
  listConnections,
  updateNote,
} from './api';

export type NoteError = 'network' | 'generic' | null;

export interface UseNote {
  note: Note | null;
  /** Names of the note's tags: what `TagEditor` takes as `selected`. */
  tags: string[];
  loading: boolean;
  error: NoteError;
  /** PATCHes the note and merges the answer; rethrows so the caller shows its copy. */
  update: (patch: NoteUpdate) => Promise<Note>;
  remove: () => Promise<void>;
  /** Reloads from the server (the retry button). */
  refresh: () => void;
  /** Merges a local change without a request (the audio-only erase answers 204). */
  merge: (local: Partial<Note>) => void;
}

interface Loaded {
  id: number;
  note: Note;
}

interface Failure {
  id: number;
  kind: Exclude<NoteError, null>;
}

/**
 * The note of the sheet: fetched on mount and whenever `noteId` changes, edited through
 * `update` (the server answer is the truth) and deleted through `remove`. Responses of a note
 * that is no longer on screen are dropped by comparing ids, never by a stale closure.
 */
export function useNote(noteId: number): UseNote {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getNote(noteId).then(
      (next) => {
        if (active) setLoaded({ id: noteId, note: next });
      },
      (err: unknown) => {
        if (!active) return;
        setFailure({
          id: noteId,
          kind: err instanceof ApiError && err.status === 0 ? 'network' : 'generic',
        });
      },
    );
    return () => {
      active = false;
    };
  }, [noteId, attempt]);

  const note = loaded?.id === noteId ? loaded.note : null;
  const error = failure?.id === noteId ? failure.kind : null;
  const loading = note === null && error === null;

  const update = useCallback(
    async (patch: NoteUpdate) => {
      const next = await updateNote(noteId, patch);
      setLoaded((prev) =>
        prev === null || prev.id === noteId ? { id: noteId, note: next } : prev,
      );
      return next;
    },
    [noteId],
  );

  const merge = useCallback(
    (local: Partial<Note>) => {
      setLoaded((prev) =>
        prev?.id === noteId ? { id: noteId, note: { ...prev.note, ...local } } : prev,
      );
    },
    [noteId],
  );

  const remove = useCallback(() => deleteNote(noteId), [noteId]);
  const refresh = useCallback(() => {
    setFailure(null);
    setAttempt((n) => n + 1);
  }, []);

  return {
    note,
    tags: note?.tags.map((tag) => tag.name) ?? [],
    loading,
    error,
    update,
    remove,
    refresh,
    merge,
  };
}

interface ConnectionsState {
  id: number;
  list: Connection[];
  failed: boolean;
}

export interface UseConnections {
  connections: Connection[];
  loading: boolean;
  failed: boolean;
  /** Reloads the list (after an unlink answered 204, or the retry button). Never throws. */
  reload: () => Promise<void>;
}

/** The note's connections, owned by the sheet and shared by the inline block and the drawer. */
export function useConnections(noteId: number): UseConnections {
  const [state, setState] = useState<ConnectionsState | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await listConnections(noteId);
      setState({ id: noteId, list, failed: false });
    } catch {
      setState({ id: noteId, list: [], failed: true });
    }
  }, [noteId]);

  useEffect(() => {
    let active = true;
    listConnections(noteId).then(
      (list) => {
        if (active) setState({ id: noteId, list, failed: false });
      },
      () => {
        if (active) setState({ id: noteId, list: [], failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, [noteId]);

  const current = state?.id === noteId ? state : null;
  return {
    connections: current?.list ?? [],
    loading: current === null,
    failed: current?.failed ?? false,
    reload,
  };
}
