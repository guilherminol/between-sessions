import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatDayMonthLong } from '@/lib/datetime';

import { type AppointmentRead, type Commitment, editSession, setCommitmentDone } from './api';
import { moodLabel, sessionNumber, triageSummary } from './copy';
import { CommitmentList, LoadError } from './shared';

const copy = strings.sessions;

export interface SessionCardProps {
  session: AppointmentRead;
  onOpenNote: (id: number) => void;
  /** The card changed the session (resonated text or a commitment): the parent replaces it. */
  onChanged: (session: AppointmentRead) => void;
}

/**
 * A closed session on the Linha do tempo (C7): number, PT-BR date + mood, triage summary, *O que
 * ficou ressoando* (text → `Editar` → textarea → `Salvar` through `editSession`), the commitments
 * with checkboxes and the triaged notes by title. Everything stays editable after closing (D-09).
 */
export function SessionCard({ session, onOpenNote, onChanged }: SessionCardProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [toggleFailed, setToggleFailed] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());

  const startEdit = () => {
    setDraft(session.resonated ?? '');
    setSaveFailed(false);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setSaveFailed(false);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const updated = await editSession(session.id, { resonated: draft.trim() || null });
      setEditing(false);
      onChanged(updated);
    } catch {
      setSaveFailed(true); // the textarea stays open with what was typed
    } finally {
      setSaving(false);
    }
  };

  const toggleCommitment = async (commitment: Commitment, done: boolean) => {
    setToggleFailed(false);
    setPending((ids) => new Set(ids).add(commitment.id));
    onChanged({
      ...session,
      commitments: session.commitments.map((c) => (c.id === commitment.id ? { ...c, done } : c)),
    });
    try {
      await setCommitmentDone(commitment.id, done);
    } catch {
      onChanged({
        ...session,
        commitments: session.commitments.map((c) =>
          c.id === commitment.id ? { ...c, done: !done } : c,
        ),
      });
      setToggleFailed(true);
    } finally {
      setPending((ids) => {
        const next = new Set(ids);
        next.delete(commitment.id);
        return next;
      });
    }
  };

  const date = formatDayMonthLong(session.held_on);

  return (
    <article className="tl-card" aria-labelledby={`tl-${session.id}-title`}>
      <div className="tl-card__head">
        <h4 className="tl-card__title" id={`tl-${session.id}-title`}>
          {sessionNumber(session.number)}
        </h4>
        <span className="tl-card__date">
          {session.mood ? `${date} · ${moodLabel(session.mood)}` : date}
        </span>
      </div>
      <p className="tl-card__triage">{triageSummary(session.triage)}</p>

      <div className="tl-card__block">
        {editing ? (
          <form className="tl-card__form" onSubmit={(e) => void save(e)}>
            <textarea
              className="tl-card__textarea"
              aria-label={copy.resonatedLabel}
              value={draft}
              disabled={saving}
              aria-invalid={saveFailed ? true : undefined}
              onChange={(e) => {
                setDraft(e.target.value);
                setSaveFailed(false);
              }}
            />
            {saveFailed ? (
              <p className="tl-card__error" role="alert">
                {copy.loadError}
              </p>
            ) : null}
            <div className="tl-card__foot">
              <Button variant="secondary" type="submit" disabled={saving}>
                {copy.save}
              </Button>
              <Button variant="subtle" disabled={saving} onClick={cancelEdit}>
                {strings.common.cancel}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <span className="tl-card__label">{copy.resonatedLabel}</span>
            {session.resonated ? <p className="tl-card__body">{session.resonated}</p> : null}
            <div className="tl-card__foot">
              <button type="button" className="tl-card__edit" onClick={startEdit}>
                {copy.edit}
              </button>
            </div>
          </>
        )}
      </div>

      <CommitmentList
        commitments={session.commitments}
        label={copy.commitmentsLabel}
        pending={pending}
        onToggle={(commitment, done) => void toggleCommitment(commitment, done)}
      />
      {toggleFailed ? <LoadError /> : null}

      {session.notes.length > 0 ? (
        <ul className="tl-notes" aria-label={copy.notesLabel}>
          {session.notes.map((note) => (
            <li key={note.id}>
              <button type="button" className="tl-notes__item" onClick={() => onOpenNote(note.id)}>
                {note.title}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
