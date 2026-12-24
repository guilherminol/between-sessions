import { useCallback, useRef, useState, type ReactNode } from 'react';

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
  /** An agenda item or a timeline note was tapped: plan 03-05 opens the note sheet. Default: no-op. */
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
  const reloadKey = `${refreshKey}:${bump}`;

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

  const openNote = useCallback((id: number) => onOpenNote?.(id), [onOpenNote]);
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
        <AgendaView onOpenNote={openNote} onCloseSession={closeSession} reloadKey={reloadKey} />
      ) : (
        <TimelineView onOpenNote={openNote} reloadKey={reloadKey} />
      )}
      {noteSheet}
      {flow ? <PostSessionFlow agenda={flow} onClose={closeFlow} onSaved={saved} /> : null}
    </section>
  );
}
