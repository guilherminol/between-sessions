import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { listTags, type TagWithCount } from '@/features/inbox/api';
import { NoteSheet } from '@/features/notes/NoteSheet';
import { useOpenNote } from '@/features/notes/useOpenNote';
import { ShareSheet } from '@/features/share/ShareSheet';
import { strings } from '@/i18n';

import type { AgendaRead, AppointmentRead } from './api';
import { AgendaView } from './AgendaView';
import { PostSessionFlow } from './PostSessionFlow';
import { radioTabIndex, useRadioGroupKeys } from './useRadioGroupKeys';
import { readStoredView, type SessionsView, storeView } from './viewPreference';
import { TimelineView } from './TimelineView';

import './sessions.css';

const copy = strings.sessions;

const VIEWS: ReadonlyArray<{ value: SessionsView; label: string }> = [
  { value: 'agenda', label: copy.viewAgenda },
  { value: 'timeline', label: copy.viewTimeline },
];

export interface SessionsPageProps {
  /** An agenda item or a timeline note was tapped. When provided it replaces the page's own note sheet. */
  onOpenNote?: (id: number) => void;
  /** `Fechar sessão` was tapped. When provided it replaces the page's own `PostSessionFlow`. */
  onCloseSession?: (agenda: AgendaRead) => void;
  /** The page's own flow recorded a session (the views already refetched). */
  onSessionSaved?: (session: AppointmentRead) => void;
  /** Slot rendered under the active view — the note sheet of plan 03-05. */
  noteSheet?: ReactNode;
  /** Change to refetch the agenda and the timeline (after the sheet edits or deletes a note). */
  refreshKey?: number;
}

/**
 * The Sessões tab (D-01): the segmented `Pauta | Linha do tempo` (same radiogroup as Ajustes ›
 * Aparência: roving tabindex, arrows apply) and the chosen view.
 */
export function SessionsPage({
  onOpenNote,
  onCloseSession,
  onSessionSaved,
  noteSheet,
  refreshKey = 0,
}: SessionsPageProps) {
  const [view, setView] = useState<SessionsView>(readStoredView);
  const [flow, setFlow] = useState<AgendaRead | null>(null);
  const [bump, setBump] = useState(0);
  // Phase 5 (plan 05-06): the page's own share sheet, opened from the Pauta entry like the note sheet.
  const [shareOpen, setShareOpen] = useState(false);
  const reloadKey = `${refreshKey}:${bump}`;
  // Phase 3 (plan 03-05): the page's own note sheet, fed with the owner's tags for the chip groups.
  const ownNote = useOpenNote();
  const [tags, setTags] = useState<TagWithCount[]>([]);
  useEffect(() => {
    let active = true;
    listTags().then(
      (rows) => {
        if (active) setTags(rows);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  const select = useCallback((next: SessionsView) => {
    setView(next);
    storeView(next);
  }, []);

  const seg = useRef<HTMLDivElement>(null);
  const onKeyDown = useRadioGroupKeys(
    seg,
    VIEWS.length,
    VIEWS.findIndex((v) => v.value === view),
    (index) => {
      const next = VIEWS[index];
      if (next) select(next.value);
    },
  );

  const openNote = useCallback(
    (id: number) => {
      if (onOpenNote) onOpenNote(id);
      else ownNote.open(id);
    },
    [onOpenNote, ownNote],
  );
  const closeSession = useCallback(
    (agenda: AgendaRead) => {
      if (onCloseSession) onCloseSession(agenda);
      else setFlow(agenda); // the built-in flow over the tab (plan 03-05 may override)
    },
    [onCloseSession],
  );

  /** The flow saved: it closes and both views refetch (the agenda rolls to the next session). */
  const saved = useCallback(
    (session: AppointmentRead) => {
      setFlow(null);
      setBump((n) => n + 1);
      onSessionSaved?.(session);
    },
    [onSessionSaved],
  );
  const closeFlow = useCallback(() => setFlow(null), []);
  const openShare = useCallback(() => setShareOpen(true), []);
  const closeShare = useCallback(() => setShareOpen(false), []);

  return (
    <section className="sess">
      <h2 className="sess__title">{copy.title}</h2>
      <div
        ref={seg}
        className="view-seg"
        role="radiogroup"
        aria-label={copy.viewLabel}
        onKeyDown={onKeyDown}
      >
        {VIEWS.map((option, index) => {
          const checked = option.value === view;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              className="view-seg__option"
              aria-checked={checked}
              tabIndex={radioTabIndex(checked, index, true)}
              onClick={() => select(option.value)}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {view === 'agenda' ? (
        <AgendaView
          onOpenNote={openNote}
          onCloseSession={closeSession}
          onShare={openShare}
          reloadKey={reloadKey}
        />
      ) : (
        <TimelineView onOpenNote={openNote} reloadKey={reloadKey} />
      )}
      {noteSheet}
      {!onOpenNote && ownNote.id !== null ? (
        <NoteSheet
          noteId={ownNote.id}
          existingTags={tags}
          onClose={ownNote.close}
          onDeleted={() => {
            ownNote.close();
            setBump((n) => n + 1); // the item leaves the agenda and the timeline
          }}
        />
      ) : null}
      {/* Phase 5: the two-step share sheet over the Pauta (the entry lives in AgendaView) */}
      {shareOpen ? <ShareSheet onClose={closeShare} /> : null}
      {flow ? <PostSessionFlow agenda={flow} onClose={closeFlow} onSaved={saved} /> : null}
    </section>
  );
}
