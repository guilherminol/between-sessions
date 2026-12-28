import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { groupAgendaThemes, type ThemesResult } from '@/features/ai/api';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { CrisisBlock } from '@/features/ai/CrisisBlock';
import { useAiConsent } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { formatAppointmentDate } from '@/lib/datetime';
import { interpolate } from '@/lib/format';

import { type AgendaRead, type Commitment, getAgenda, setCommitmentDone, setNextDate } from './api';
import { sessionNumber } from './copy';
import { AgendaItemCard, CommitmentList, EmptyState, LoadError } from './shared';
import { ThemeGroups } from './ThemeGroups';
import { isPartition } from './themes';
import { radioTabIndex, useRadioGroupKeys } from './useRadioGroupKeys';

import '../share/share.css';

const copy = strings.sessions;

/** The two orders of the Pauta (C11): the date order, and the themes asked on demand. */
type AgendaOrder = 'chrono' | 'theme';

const ORDERS: ReadonlyArray<{ value: AgendaOrder; label: string }> = [
  { value: 'chrono', label: copy.orderChrono },
  { value: 'theme', label: copy.orderTheme },
];

/** What the ✦ tap leaves under the button: a status sentence (C12) or the grouping that did not fit. */
type ThemesMessage = 'refused' | 'error' | 'empty';

function themesMessageText(message: ThemesMessage): string {
  return message === 'empty' ? copy.themesEmpty : strings.ai.status[message];
}

/**
 * `Ordem cronológica | Por tema`: the same segmented radiogroup as `Pauta | Linha do tempo`
 * (roving tabindex, arrows that move focus AND check). `Por tema` stays disabled until there
 * is something to show by theme, and the arrows never land on a disabled option (APG).
 */
function OrderSegment({
  order,
  themeReady,
  onSelect,
}: {
  order: AgendaOrder;
  themeReady: boolean;
  onSelect: (next: AgendaOrder) => void;
}) {
  const seg = useRef<HTMLDivElement>(null);
  const onKeyDown = useRadioGroupKeys(
    seg,
    ORDERS.length,
    ORDERS.findIndex((option) => option.value === order),
    (index) => {
      const next = ORDERS[index];
      if (next && (next.value === 'chrono' || themeReady)) onSelect(next.value);
    },
  );

  return (
    <div
      ref={seg}
      className="view-seg agenda-order"
      role="radiogroup"
      aria-label={copy.orderLabel}
      onKeyDown={onKeyDown}
    >
      {ORDERS.map((option, index) => {
        const checked = option.value === order;
        const disabled = option.value === 'theme' && !themeReady;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            className="view-seg__option"
            aria-checked={checked}
            tabIndex={radioTabIndex(checked, index, true)}
            disabled={disabled}
            onClick={() => {
              if (!disabled) onSelect(option.value);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface AgendaViewProps {
  /** Opens the note sheet for a tapped item (D-03: no inline status control on the agenda). */
  onOpenNote: (id: number) => void;
  /** `Fechar sessão` was tapped with the agenda as loaded. */
  onCloseSession: (agenda: AgendaRead) => void;
  /** `Compartilhar seleção` (Phase 5, C1) was tapped under the session card: the page opens the share sheet. */
  onShare: () => void;
  /** Bump to refetch (a session was saved, a note changed in the sheet). */
  reloadKey?: number | string;
}

/**
 * Pauta (Sketch 007): session number + editable next date, the week's commitments, the items that
 * open the note sheet and the single `Fechar sessão` call to action. Fetches `getAgenda()` on
 * mount; every change is applied from its own response and reverted with an error when it fails.
 *
 * Phase 4 (C11): the items stay in the chronological order by default; `✦ Agrupar por tema` asks
 * the backend for short themes over the current agenda and the `Ordem cronológica | Por tema`
 * control switches between the two. The grouping is view state only — no note, agenda or session
 * is ever written by it (D-04), and the consent gate for the first AI tap is mounted here.
 *
 * Phase 5 (C1): `Compartilhar seleção` sits under the session card and opens the share sheet
 * through `onShare`; the entry itself sends nothing (D-01).
 */
export function AgendaView({
  onOpenNote,
  onCloseSession,
  onShare,
  reloadKey = 0,
}: AgendaViewProps) {
  const [agenda, setAgenda] = useState<AgendaRead | null>(null);
  const [failed, setFailed] = useState(false);
  const [toggleFailed, setToggleFailed] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const [editingDate, setEditingDate] = useState(false);
  const [draft, setDraft] = useState('');
  const [dateFailed, setDateFailed] = useState(false);
  const [savingDate, setSavingDate] = useState(false);
  const [order, setOrder] = useState<AgendaOrder>('chrono');
  const [themes, setThemes] = useState<ThemesResult | null>(null);
  const [grouping, setGrouping] = useState(false);
  const [message, setMessage] = useState<ThemesMessage | null>(null);
  const [crisis, setCrisis] = useState(false);
  const requestRef = useRef(0);
  const hintId = useId();
  // Consent of the first AI tap (D-06): `given === false` disables ✦; `ensure()` opens the gate
  const { given, ensure } = useAiConsent();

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

  /**
   * `✦ Agrupar por tema`: consent first (D-06 — the gate opens on the first AI tap), then one
   * request over the agenda as it was tapped. A crisis answer shows the crisis block in place of
   * the groups (D-07); a refused or failed answer is a sentence under the button, the list stays;
   * a grouping that does not place every item exactly once is never shown (AIS-04). Nothing is
   * written: the answer only becomes the `Por tema` view (D-04).
   */
  const group = async () => {
    const current = agenda;
    if (grouping || !current || given === false) return;
    setMessage(null);
    setCrisis(false);
    if (!(await ensure())) return; // declined: the button is disabled with consentRequired from now on
    setGrouping(true);
    try {
      const outcome = await groupAgendaThemes();
      if (!outcome.ok) {
        if (outcome.reason === 'crisis') {
          setCrisis(true);
          setOrder('theme');
        } else if (outcome.reason === 'refused' || outcome.reason === 'error') {
          setMessage(outcome.reason);
        }
        // 'consent': the gate was declined on the 403 path inside the request; nothing more to say
        return;
      }
      if (
        !isPartition(
          outcome.value.groups,
          current.items.map((note) => note.id),
        )
      ) {
        setMessage('empty');
        return;
      }
      setThemes(outcome.value);
      setOrder('theme');
    } finally {
      setGrouping(false);
    }
  };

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
  // Only a grouping that still describes this agenda is shown; a refetch that changed the items
  // (a note deleted in the sheet) drops it back to the chronological order.
  const themed =
    themes !== null &&
    isPartition(
      themes.groups,
      items.map((note) => note.id),
    )
      ? themes
      : null;
  const themeReady = themed !== null || crisis;
  const shownOrder: AgendaOrder = order === 'theme' && !themeReady ? 'chrono' : order;
  const canGroup = !grouping && given !== false && items.length > 0;
  const groupHint = given === false ? strings.ai.status.consentRequired : copy.groupByThemeHint;

  return (
    <section className="agenda" aria-busy="false" aria-label={copy.viewAgenda}>
      <OrderSegment order={shownOrder} themeReady={themeReady} onSelect={setOrder} />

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

      {/* Phase 5 (C1): the way into the share sheet — under the session card; it sends nothing */}
      <div className="share-entry">
        <Button variant="secondary" onClick={() => onShare()}>
          {strings.share.entry}
        </Button>
        <span className="hint">{strings.share.entryHint}</span>
      </div>

      <CommitmentList
        commitments={agenda.commitments}
        label={copy.commitmentsTitle}
        hint={copy.commitmentsHint}
        emptyHint={copy.commitmentsEmpty}
        pending={pending}
        onToggle={(commitment, done) => void toggleCommitment(commitment, done)}
      />
      {toggleFailed ? <LoadError onRetry={load} /> : null}

      {shownOrder === 'theme' ? (
        crisis ? (
          <CrisisBlock />
        ) : (
          <div className="agenda-themes-view">
            <p className="agenda-themes__hint" role="status">
              {copy.themesHint}
            </p>
            {themed ? (
              <ThemeGroups
                groups={themed.groups}
                items={items}
                rolledFrom={agenda.rolled_from}
                onOpenNote={onOpenNote}
              />
            ) : null}
          </div>
        )
      ) : (
        <>
          <div className="agenda-themes">
            {/* Both labels share one grid cell, so the busy button keeps the size of the idle one */}
            <Button
              variant="secondary"
              className="agenda-themes__btn"
              onClick={() => void group()}
              disabled={!canGroup}
              aria-busy={grouping || undefined}
              aria-describedby={hintId}
            >
              <span className="agenda-themes__label" aria-hidden={grouping || undefined}>
                {copy.groupByTheme}
              </span>
              <span className="agenda-themes__label" aria-hidden={!grouping || undefined}>
                {copy.grouping}
              </span>
            </Button>
            <p
              id={hintId}
              className="agenda-themes__hint"
              role={given === false ? 'alert' : undefined}
            >
              {groupHint}
            </p>
            {message ? (
              <p className="agenda-themes__error" role="alert">
                {themesMessageText(message)}
              </p>
            ) : null}
          </div>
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
        </>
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
      {/* The LGPD consent of the first AI tap (D-06): mounted where the ✦ button lives */}
      <ConsentGate />
    </section>
  );
}
