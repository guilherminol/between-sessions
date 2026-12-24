import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatAppointmentDate } from '@/lib/datetime';
import { interpolate } from '@/lib/format';

import { type AgendaRead, type Commitment, getAgenda, setCommitmentDone, setNextDate } from './api';
import { sessionNumber } from './copy';
import { AgendaItemCard, CommitmentList, EmptyState, LoadError } from './shared';

const copy = strings.sessions;

export interface AgendaViewProps {
  /** Opens the note sheet for a tapped item (D-03: no inline status control on the agenda). */
  onOpenNote: (id: number) => void;
  /** `Fechar sessão` was tapped with the agenda as loaded. */
  onCloseSession: (agenda: AgendaRead) => void;
  /** Bump to refetch (a session was saved, a note changed in the sheet). */
  reloadKey?: number | string;
}

/**
 * Pauta (Sketch 007): session number + editable next date, the week's commitments, the items that
 * open the note sheet and the single `Fechar sessão` call to action. Fetches `getAgenda()` on
 * mount; every change is applied from its own response and reverted with an error when it fails.
 */
export function AgendaView({ onOpenNote, onCloseSession, reloadKey = 0 }: AgendaViewProps) {
  const [agenda, setAgenda] = useState<AgendaRead | null>(null);
  const [failed, setFailed] = useState(false);
  const [toggleFailed, setToggleFailed] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const [editingDate, setEditingDate] = useState(false);
  const [draft, setDraft] = useState('');
  const [dateFailed, setDateFailed] = useState(false);
  const [savingDate, setSavingDate] = useState(false);
  const requestRef = useRef(0);

  // Later requests win: a slow earlier response never overwrites the agenda (reloadKey, retry).
  const load = useCallback((): void => {
    const request = ++requestRef.current;
    getAgenda().then(
      (next) => {
        if (request !== requestRef.current) return;
        setAgenda(next);
        setFailed(false);
        setToggleFailed(false);
      },
      () => {
        if (request === requestRef.current) setFailed(true);
      },
    );
  }, []);

  useEffect(load, [load, reloadKey]);

  const toggleCommitment = async (commitment: Commitment, done: boolean) => {
    const current = agenda;
    if (!current) return;
    setToggleFailed(false);
    setPending((ids) => new Set(ids).add(commitment.id));
    setAgenda({
      ...current,
      commitments: current.commitments.map((c) => (c.id === commitment.id ? { ...c, done } : c)),
    });
    try {
      await setCommitmentDone(commitment.id, done);
    } catch {
      // optimistic: put the checkbox back and say so calmly (Tentar de novo reloads the agenda)
      setAgenda((latest) =>
        latest
          ? {
              ...latest,
              commitments: latest.commitments.map((c) =>
                c.id === commitment.id ? { ...c, done: !done } : c,
              ),
            }
          : latest,
      );
      setToggleFailed(true);
    } finally {
      setPending((ids) => {
        const next = new Set(ids);
        next.delete(commitment.id);
        return next;
      });
    }
  };

  const startEditDate = () => {
    if (!agenda) return;
    setDraft(agenda.next_appointment_on ?? '');
    setDateFailed(false);
    setEditingDate(true);
  };

  const saveDate = async (event: FormEvent) => {
    event.preventDefault();
    if (savingDate) return;
    setSavingDate(true);
    setDateFailed(false);
    try {
      const res = await setNextDate(draft || null);
      setAgenda((latest) =>
        latest ? { ...latest, next_appointment_on: res.next_appointment_on } : latest,
      );
      setEditingDate(false);
    } catch {
      setDateFailed(true); // the input stays open with what was typed
    } finally {
      setSavingDate(false);
    }
  };

  const busy = agenda === null && !failed;

  if (busy) {
    return <section className="agenda" aria-busy="true" aria-label={copy.viewAgenda} />;
  }

  if (!agenda) {
    return (
      <section className="agenda" aria-label={copy.viewAgenda}>
        <LoadError onRetry={load} />
      </section>
    );
  }

  const toBring = agenda.items.filter((n) => n.status === 'para_levar');
  const items = [...toBring, ...agenda.items.filter((n) => n.status !== 'para_levar')];

  return (
    <section className="agenda" aria-busy="false" aria-label={copy.viewAgenda}>
      <header className="agenda-head">
        <h3 className="agenda-head__num">{sessionNumber(agenda.number)}</h3>
        {editingDate ? (
          <form className="agenda-head__form" onSubmit={(e) => void saveDate(e)}>
            <label className="agenda-head__label" htmlFor="agenda-next-date">
              {copy.nextAppointmentLabel}
            </label>
            <input
              id="agenda-next-date"
              type="date"
              className="agenda-head__input"
              value={draft}
              disabled={savingDate}
              aria-invalid={dateFailed ? true : undefined}
              aria-describedby={dateFailed ? 'agenda-next-date-error' : undefined}
              onChange={(e) => {
                setDraft(e.target.value);
                setDateFailed(false);
              }}
            />
            {dateFailed ? (
              <p id="agenda-next-date-error" className="agenda-head__error" role="alert">
                {copy.loadError}
              </p>
            ) : null}
            <div className="agenda-head__row">
              <Button variant="secondary" type="submit" disabled={savingDate}>
                {copy.saveDate}
              </Button>
              <Button variant="subtle" disabled={savingDate} onClick={() => setEditingDate(false)}>
                {copy.cancelDate}
              </Button>
            </div>
          </form>
        ) : (
          <p className="agenda-head__date">
            {agenda.next_appointment_on
              ? interpolate(copy.nextAppointment, {
                  date: formatAppointmentDate(agenda.next_appointment_on),
                })
              : copy.nextAppointmentUndated}{' '}
            <button type="button" className="agenda-head__edit" onClick={startEditDate}>
              {copy.editDate}
            </button>
          </p>
        )}
      </header>

      <CommitmentList
        commitments={agenda.commitments}
        label={copy.commitmentsTitle}
        hint={copy.commitmentsHint}
        emptyHint={copy.commitmentsEmpty}
        pending={pending}
        onToggle={(commitment, done) => void toggleCommitment(commitment, done)}
      />
      {toggleFailed ? <LoadError onRetry={load} /> : null}

      {items.length === 0 ? (
        <EmptyState title={copy.emptyTitle} body={copy.emptyBody} />
      ) : (
        <section className="agenda-items-block" aria-labelledby="agenda-items-title">
          <h4 className="section-label" id="agenda-items-title">
            {interpolate(copy.itemsTitle, { n: toBring.length })}
          </h4>
          <ul className="agenda-items">
            {items.map((note) => (
              <AgendaItemCard
                key={note.id}
                note={note}
                rolledFrom={note.appointment_id ?? agenda.rolled_from}
                onOpen={onOpenNote}
              />
            ))}
          </ul>
          <p className="hint">{copy.itemsHint}</p>
        </section>
      )}

      <div className="agenda-cta">
        <Button
          variant="primary"
          className="agenda-cta__btn"
          onClick={() => onCloseSession(agenda)}
        >
          {copy.closeSession}
        </Button>
        <p className="hint">{copy.closeSessionHint}</p>
      </div>
    </section>
  );
}
