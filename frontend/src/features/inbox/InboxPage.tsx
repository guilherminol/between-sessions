import { useCallback, useEffect, useRef, useState } from 'react';

import { ErrorBanner } from '@/features/shell/ErrorBanner';
import { ApiError } from '@/lib/api';
import {
  type RecordingRecord,
  deleteRecording,
  getBlob,
  listReady,
  patchRecording,
  useRecovery,
} from '@/features/voice/lib';
import {
  attachAudio,
  getTranscriptionConfig,
  type TranscriptionConfig,
} from '@/features/voice/api';
import type { SaveVoiceInput, SaveVoiceOutcome } from '@/features/voice/ui/VoiceSheet';
import { RecoveryBanner } from '@/features/voice/ui/RecoveryBanner';
import { VoiceSheet } from '@/features/voice/ui/VoiceSheet';
import { NoteSheet } from '@/features/notes/NoteSheet';
import { useOpenNote } from '@/features/notes/useOpenNote';

import './inbox.css';
import { type TagWithCount, listTags } from './api';
import { NoteComposer } from './NoteComposer';
import { NoteFilterBar } from './NoteFilterBar';
import { NoteList } from './NoteList';
import { useNotes, type NoteView } from './useNotes';

export function InboxPage() {
  // Phase 3 (D-07): the search text and the pressed tag chip live here, never persisted.
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const { notes, loading, error, refresh, addNote, searching, filtered } = useNotes({
    q: query,
    tag,
  });
  const [composerError, setComposerError] = useState<'network' | 'generic' | null>(null);
  // Phase 3 (plan 03-05): a synced card opens the note sheet; a deletion refetches the list.
  const openNote = useOpenNote();

  // Voice: provider badge, the sheet and the recovery queue. The owner's tags (one GET /api/tags)
  // feed both the filter chips and the sheet's suggestions.
  const recovery = useRecovery();
  const [config, setConfig] = useState<TranscriptionConfig | null>(null);
  const [tags, setTags] = useState<TagWithCount[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [recoverId, setRecoverId] = useState<number | null>(null);
  const [pendingAttach, setPendingAttach] = useState<RecordingRecord[]>([]);
  const attachingRef = useRef(new Set<number>()); // one attach per recording, however often the effect re-runs

  useEffect(() => {
    let active = true;
    getTranscriptionConfig().then(
      (c) => {
        if (active) setConfig(c);
      },
      () => undefined,
    );
    listTags().then(
      (t) => {
        if (active) setTags(t);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  const save = async (body: string) => {
    setComposerError(null);
    const outcome = await addNote(body);
    if (outcome.queued) setComposerError('network'); // calm banner: the note is safe on the phone
  };

  const shownError = error ?? composerError;

  /**
   * Voice note saved through the outbox (D-02 deletion rules): the recording is deleted right away
   * unless the patient kept the audio — then it stays `ready` (flagged keepAudio) until the attach
   * effect below has uploaded it to the synced server note.
   */
  const saveVoiceNote = useCallback(
    async ({
      body,
      tags: selected,
      keepAudio,
      recording,
      transcript,
    }: SaveVoiceInput): Promise<SaveVoiceOutcome> => {
      await addNote(body, {
        source: 'voice',
        rawTranscript: transcript.raw_transcript,
        tags: selected,
        clientId: recording.clientId,
        occurredAt: recording.occurredAt,
      });
      if (keepAudio) {
        await patchRecording(recording.id as number, { state: 'ready', keepAudio: true });
        return { deleteRecording: false };
      }
      return { deleteRecording: true };
    },
    [addNote],
  );

  // Recordings waiting for their note to reach the server (keep-audio) or that simply synced without audio.
  useEffect(() => {
    let active = true;
    const synced = new Map<string, NoteView>();
    for (const n of notes) if (n.serverId !== null) synced.set(n.clientId, n);
    listReady().then(
      (rows) => {
        if (active) setPendingAttach(rows.filter((r) => r.keepAudio && synced.has(r.clientId)));
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [notes]);

  useEffect(() => {
    if (pendingAttach.length === 0) return;
    let active = true;
    (async () => {
      for (const row of pendingAttach) {
        const id = row.id as number;
        if (attachingRef.current.has(id)) continue; // already uploading: never a second POST
        const note = notes.find((n) => n.clientId === row.clientId && n.serverId !== null);
        if (!note?.serverId) continue;
        attachingRef.current.add(id);
        try {
          await attachAudio(note.serverId, await getBlob(id), row.mimeType, row.durationMs);
          await deleteRecording(id);
        } catch (err) {
          if (err instanceof ApiError && err.status >= 500) continue; // retry on the next pass
          await deleteRecording(id); // the server will never take it: do not loop forever
        } finally {
          attachingRef.current.delete(id);
        }
        if (!active) return;
      }
    })();
    return () => {
      active = false;
    };
  }, [pendingAttach, notes]);

  // The banner offers recordings that are not merely waiting for their synced note.
  const syncedClientIds = new Set(notes.filter((n) => n.serverId !== null).map((n) => n.clientId));
  const offerable = recovery.ready.filter((r) => !(r.keepAudio && syncedClientIds.has(r.clientId)));

  return (
    <div className="inbox">
      <NoteComposer
        onSave={save}
        voicePending={false}
        onStartRecording={() => {
          setRecoverId(null);
          setSheetOpen(true);
        }}
      />
      <RecoveryBanner
        interrupted={recovery.interrupted}
        ready={offerable}
        recovering={recovery.recovering}
        onRecover={(id) => {
          setRecoverId(id);
          setSheetOpen(true);
          return Promise.resolve();
        }}
        onDiscard={recovery.discard}
      />
      <NoteFilterBar
        query={query}
        tag={tag}
        tags={tags}
        onQueryChange={setQuery}
        onTagChange={setTag}
        onClear={() => {
          setQuery('');
          setTag(null);
        }}
      />
      <NoteList
        notes={notes}
        loading={loading}
        error={shownError}
        filtered={filtered}
        searching={searching}
        onRetry={() => {
          setComposerError(null);
          void refresh();
        }}
        onOpenNote={openNote.open}
      />
      {openNote.id !== null ? (
        <NoteSheet
          noteId={openNote.id}
          existingTags={tags}
          onClose={openNote.close}
          // Phase 4 (D-03): the radar's `ver`/related links open the other note in this sheet.
          onOpenNote={openNote.open}
          onDeleted={() => {
            openNote.close();
            void refresh();
          }}
        />
      ) : null}
      {loading && shownError ? (
        <ErrorBanner kind={shownError} onRetry={() => void refresh()} />
      ) : null}
      <VoiceSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setRecoverId(null);
        }}
        provider={config?.provider ?? null}
        recoverId={recoverId}
        existingTags={tags}
        onSave={saveVoiceNote}
      />
    </div>
  );
}
