import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { interpolate } from '@/lib/format';
import { useFocusTrap } from '@/features/voice/ui/useFocusTrap';

import {
  type AgendaRead,
  type AppointmentRead,
  type Mood,
  type TriageStatus,
  closeSession,
} from './api';
import { triageCounter } from './copy';
import { DictationSheet } from './DictationSheet';
import { radioTabIndex, useRadioGroupKeys } from './useRadioGroupKeys';

const copy = strings.sessions;
const ps = copy.postSession;

/** `POST /api/appointments` limits (plan 03-01): ≤ 10 commitments, 1–120 code points each. */
const COMMITMENT_LIMIT = 10;
const COMMITMENT_MAX_CHARS = 120;
/** The confirmation "registrada" stays readable before the parent closes the flow. */
const SAVED_LINGER_MS = 800;

const TRIAGE_OPTIONS: ReadonlyArray<{ value: TriageStatus; label: string }> = [
  { value: 'citado', label: ps.citado },
  { value: 'rola', label: ps.rola },
  { value: 'nao_rolar', label: ps.naoRolar },
];

const MOODS: ReadonlyArray<Mood> = ['mais_leve', 'pensativo', 'mexido', 'cansado'];

export interface PostSessionFlowProps {
  /** The agenda as loaded when `Fechar sessão` was tapped: its items are triaged here. */
  agenda: AgendaRead;
  /** `‹ Voltar` on step 1, `Fechar` or Escape: the flow goes away without saving. */
  onClose: () => void;
  /** The session was recorded on the server; the parent closes the flow and refreshes. */
  onSaved?: (session: AppointmentRead) => void;
}

type TriageMap = Record<number, TriageStatus>;
type CommitmentError = 'tooLong' | 'limit' | null;

/** One agenda item's three-state choice (C19): a radiogroup with the APG keys. */
function TriageGroup({
  label,
  value,
  onChange,
}: {
  label: string;
  value: TriageStatus | null;
  onChange: (next: TriageStatus) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // -1 while unchecked: the first arrow checks the first option (or the last with Left/Up)
  const onKeyDown = useRadioGroupKeys(
    ref,
    TRIAGE_OPTIONS.length,
    value ? TRIAGE_OPTIONS.findIndex((o) => o.value === value) : -1,
    (index) => {
      const option = TRIAGE_OPTIONS[index];
      if (option) onChange(option.value);
    },
  );
  return (
    <div ref={ref} className="triage" role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {TRIAGE_OPTIONS.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            className="triage__option"
            data-state={option.value}
            aria-checked={checked}
            tabIndex={radioTabIndex(checked, index, value !== null)}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** The mood pills (C20): single-select chips, same keys. */
function MoodGroup({ value, onChange }: { value: Mood | null; onChange: (next: Mood) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const labelId = 'ps-mood-label';
  const onKeyDown = useRadioGroupKeys(
    ref,
    MOODS.length,
    value ? MOODS.indexOf(value) : -1,
    (index) => {
      const mood = MOODS[index];
      if (mood) onChange(mood);
    },
  );
  return (
    <div className="ps__block">
      <p className="section-label" id={labelId}>
        {ps.moodLabel}
      </p>
      <div
        ref={ref}
        className="chips"
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKeyDown}
      >
        {MOODS.map((mood, index) => {
          const checked = mood === value;
          return (
            <button
              key={mood}
              type="button"
              role="radio"
              className={checked ? 'chip chip--on' : 'chip'}
              aria-checked={checked}
              tabIndex={radioTabIndex(checked, index, value !== null)}
              onClick={() => onChange(mood)}
            >
              {copy.mood[mood]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The 3-step post-session flow (C18–C21, D-09): (1) triage every agenda item as `✓ Citado`,
 * `→ Rola` or `· Não rolar` with a live counter — undecided items are left out of the payload so
 * the server rolls them; (2) *O que ficou ressoando* with optional dictation and the mood;
 * (3) the week's commitments. Every step has `Pular`; on the last one it finishes.
 *
 * Navigation keeps every answer (owner decision after the Phase 3 real-phone check): `‹ Voltar`
 * goes back one step and closes the flow on step 1; the stepper steps are buttons that jump
 * straight to any step; `Fechar` leaves without saving from any step.
 */
export function PostSessionFlow({ agenda, onClose, onSaved }: PostSessionFlowProps) {
  const [step, setStep] = useState(1);
  const [triage, setTriage] = useState<TriageMap>({});
  const [resonated, setResonated] = useState('');
  const [mood, setMood] = useState<Mood | null>(null);
  const [commitments, setCommitments] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [commitmentError, setCommitmentError] = useState<CommitmentError>(null);
  const [dictating, setDictating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<AppointmentRead | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lingerRef = useRef<number | null>(null);
  const titleId = 'ps-title';
  /** While the session is being saved (or just was) nothing navigates away. */
  const locked = saving || saved !== null;

  useEffect(
    () => () => {
      if (lingerRef.current !== null) window.clearTimeout(lingerRef.current);
    },
    [],
  );

  // A step change starts at the top: the title and the stepper are where the patient landed.
  useEffect(() => {
    if (dialogRef.current !== null) dialogRef.current.scrollTop = 0;
  }, [step]);

  const finish = async () => {
    if (locked) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const created = await closeSession({
        held_on: new Date().toISOString(),
        triage: agenda.items.flatMap((note) => {
          const status = triage[note.id];
          return status ? [{ note_id: note.id, status }] : [];
        }),
        resonated: resonated.trim() || null,
        mood,
        commitments,
      });
      setSaved(created);
      lingerRef.current = window.setTimeout(() => onSaved?.(created), SAVED_LINGER_MS);
    } catch {
      setSaveFailed(true); // the flow stays open with everything as typed
    } finally {
      setSaving(false);
    }
  };

  const skip = () => {
    if (locked) return;
    if (step < 3) setStep(step + 1);
    else void finish();
  };

  /** `‹ Voltar`: one step back; on the first step the flow goes away (nothing is saved). */
  const goBack = () => {
    if (locked) return;
    if (step > 1) setStep(step - 1);
    else onClose();
  };

  /** Stepper: straight to a step, every answer kept (the state lives above the steps). */
  const goTo = (next: number) => {
    if (locked || next === step) return;
    setStep(next);
  };

  const addCommitment = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (Array.from(text).length > COMMITMENT_MAX_CHARS) {
      setCommitmentError('tooLong');
      return;
    }
    if (commitments.length >= COMMITMENT_LIMIT) {
      setCommitmentError('limit');
      return;
    }
    setCommitments((list) => [...list, text]);
    setDraft('');
    setCommitmentError(null);
  };

  // Escape closes, but never while the session is being saved (or just was).
  const escapeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    escapeRef.current = () => {
      if (!locked) onClose();
    };
  }, [locked, onClose]);
  const onEscape = useCallback(() => escapeRef.current(), []);
  useFocusTrap(dialogRef, true, onEscape);

  /** The cleaned transcript lands after what was typed, with one space before. */
  const appendDictation = useCallback((text: string) => {
    setResonated((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
  }, []);
  const endDictation = useCallback(() => {
    setDictating(false);
    textareaRef.current?.focus(); // back where the patient was writing (the sheet is going away)
  }, []);

  const decided: Record<TriageStatus, number> = { citado: 0, rola: 0, nao_rolar: 0 };
  for (const note of agenda.items) {
    const status = triage[note.id];
    if (status) decided[status] += 1;
  }
  const undecided = agenda.items.length - decided.citado - decided.rola - decided.nao_rolar;
  const counter = agenda.items.length > 0 ? triageCounter({ ...decided, undecided }) : null;

  return (
    <div className="ps-root">
      <div className="ps-backdrop" aria-hidden="true" />
      <div
        ref={dialogRef}
        className="ps-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="ps__top">
          <button type="button" className="ps__back" onClick={goBack} disabled={locked}>
            <span aria-hidden="true">‹ </span>
            {ps.back}
          </button>
          <p className="ps__stepof">{interpolate(ps.stepOf, { step })}</p>
          <button type="button" className="ps__close" onClick={onClose} disabled={locked}>
            {ps.close}
          </button>
        </div>
        <h2 className="ps__title" id={titleId}>
          {interpolate(ps.title, { n: agenda.number })}
        </h2>
        <ol className="stepper">
          {ps.steps.map((label, index) => {
            const current = index + 1 === step;
            return (
              <Fragment key={label}>
                {index > 0 ? (
                  <li className="stepper__line" aria-hidden="true">
                    <span />
                  </li>
                ) : null}
                <li className="stepper__item">
                  <button
                    type="button"
                    className="stepper__step"
                    aria-current={current ? 'step' : undefined}
                    disabled={locked}
                    onClick={() => goTo(index + 1)}
                  >
                    <span className="stepper__num">{index + 1}</span>{' '}
                    <span className="stepper__label">{label}</span>
                  </button>
                </li>
              </Fragment>
            );
          })}
        </ol>

        <div className="ps">
          {step === 1 && counter !== null ? (
            <p className="ps__count" aria-live="polite">
              {counter}
            </p>
          ) : null}

          {step === 1 && agenda.items.length > 0 ? (
            <div className="ps__card">
              {agenda.items.map((note) => (
                <div className="ps__item" key={note.id}>
                  <div className="ps__item-head">
                    <span className="ed-title">{note.title}</span>
                    <span className="ed-date">{formatRelativeDay(note.occurred_at)}</span>
                  </div>
                  <TriageGroup
                    label={interpolate(ps.triageLabel, { title: note.title })}
                    value={triage[note.id] ?? null}
                    onChange={(next) => setTriage((map) => ({ ...map, [note.id]: next }))}
                  />
                </div>
              ))}
            </div>
          ) : null}

          {step === 2 ? (
            <>
              <div className="ps__card">
                <label className="section-label" htmlFor="ps-resonated">
                  {ps.resonatedLabel}
                </label>
                <textarea
                  id="ps-resonated"
                  ref={textareaRef}
                  className="ps__textarea"
                  placeholder={ps.resonatedPlaceholder}
                  value={resonated}
                  onChange={(e) => setResonated(e.target.value)}
                />
                <div className="ps__foot">
                  {dictating ? (
                    <span className="dictating" role="status">
                      <i aria-hidden="true" />
                      {ps.dictating}
                    </span>
                  ) : (
                    <Button variant="secondary" onClick={() => setDictating(true)}>
                      <span aria-hidden="true">● </span>
                      {ps.dictate}
                    </Button>
                  )}
                  <span className="hint">
                    {dictating ? ps.dictatingHint : ps.resonatedOptional}
                  </span>
                </div>
              </div>
              <div className="ps__card">
                <MoodGroup value={mood} onChange={setMood} />
              </div>
            </>
          ) : null}

          {step === 3 ? (
            <div className="ps__card">
              <p className="section-label">{ps.commitmentsTitle}</p>
              {commitments.length === 0 ? (
                <p className="hint">{ps.commitmentsEmpty}</p>
              ) : (
                <ul className="ps__commitments">
                  {commitments.map((text, index) => (
                    <li key={`${index}-${text}`} className="ps__commitment">
                      <span className="ps__commitment-text">{text}</span>
                      <button
                        type="button"
                        className="ps__remove"
                        aria-label={interpolate(ps.removeCommitment, { text })}
                        onClick={() => {
                          setCommitments((list) => list.filter((_, i) => i !== index));
                          setCommitmentError(null); // there is room again
                        }}
                      >
                        {ps.remove}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form className="add-row" onSubmit={addCommitment}>
                <input
                  type="text"
                  className="add-row__input"
                  aria-label={ps.newCommitmentPlaceholder}
                  aria-invalid={commitmentError ? true : undefined}
                  placeholder={ps.newCommitmentPlaceholder}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setCommitmentError(null);
                  }}
                />
                <Button variant="secondary" type="submit">
                  {ps.addCommitment}
                </Button>
              </form>
              {commitmentError ? (
                <p className="ps__error" role="alert">
                  {commitmentError === 'tooLong' ? ps.commitmentTooLong : ps.commitmentsLimit}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {saveFailed ? (
          <p className="ps__error" role="alert">
            {ps.saveError}
          </p>
        ) : null}
        {saved ? (
          <p className="ps__status" role="status">
            {interpolate(ps.saved, { n: saved.number })}
          </p>
        ) : null}

        <div className="ps__foot ps__foot--main">
          <button type="button" className="ps__skip" onClick={skip} disabled={locked}>
            {ps.skip}
          </button>
          {step < 3 ? (
            <Button variant="primary" className="ps__main" onClick={skip} disabled={locked}>
              {ps.next}
            </Button>
          ) : (
            <Button
              variant="primary"
              className="ps__main"
              aria-busy={saving}
              disabled={locked}
              onClick={() => void finish()}
            >
              {saving ? ps.saving : ps.finish}
            </Button>
          )}
        </div>
      </div>
      {dictating ? <DictationSheet onText={appendDictation} onClose={endDictation} /> : null}
    </div>
  );
}
