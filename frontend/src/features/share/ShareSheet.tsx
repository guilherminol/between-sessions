/**
 * The share sheet (Sketch 009, C2): the full-screen two-step dialog that `Compartilhar seleção`
 * opens over the Pauta — `1 Selecionar` (the agenda on top, the Caderno search, the optional
 * commitments) and `2 Prévia e link`. `‹ Voltar` goes back one step and closes from the first;
 * Escape is Voltar; focus lands on the first control, Tab stays inside, and focus returns to the
 * entry on close. The shell (`.ns`, `.ns__top`, `.ns__back`, `.pill`) is the note sheet's.
 *
 * The sheet reads the agenda itself (`getAgenda()`: the block on top and the commitments) and
 * searches the Caderno through `searchNotes()` with the debounce of the Sessões views. Nothing
 * is shared, created or synthesized before a tap (D-01, D-02).
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { useFocusTrap } from '@/features/voice/ui/useFocusTrap';
import { strings } from '@/i18n';
import { type AgendaRead, getAgenda, searchNotes, type SessionNote } from '@/features/sessions/api';
import { useDebouncedValue } from '@/features/sessions/useDebouncedValue';

import { type SharePayload } from './api';
import { SharePreview, type ShareDraft } from './SharePreview';
import { MAX_SHARE_NOTES, ShareSelection } from './ShareSelection';

import '../voice/ui/voice.css';
import '../notes/notes.css';
import '../sessions/sessions.css';
import './share.css';

const copy = strings.share;

/** The same debounce as the timeline search: one request per burst of keystrokes. */
const SEARCH_DEBOUNCE_MS = 250;

/** The two steps of the stepper, in order; the strings already carry their numbers. */
const STEPS = [copy.steps.select, copy.steps.preview] as const;

/** One answered search, tagged with the query it describes. */
interface SearchAnswer {
  query: string;
  notes: SessionNote[];
  failed: boolean;
}

export interface ShareSheetProps {
  /** `‹ Voltar` on step 1, or Escape: the parent unmounts the sheet (focus goes back to the entry). */
  onClose: () => void;
}

export function ShareSheet({ onClose }: ShareSheetProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [agenda, setAgenda] = useState<AgendaRead | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const [includeCommitments, setIncludeCommitments] = useState(false);
  const [search, setSearch] = useState('');
  const [answer, setAnswer] = useState<SearchAnswer | null>(null);
  // What step 2 typed (alias, opening note): kept across `Editar seleção` so going back to add a
  // note never costs the user their words.
  const [draft, setDraft] = useState<ShareDraft>({ label: '', intro: '' });
  const titleId = useId();
  const sheetRef = useRef<HTMLElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const requestRef = useRef(0);
  const query = useDebouncedValue(search, SEARCH_DEBOUNCE_MS).trim();
  // The preview and the created link are built from the same payload (T-05-18), in the tap order.
  const payload = useMemo<SharePayload>(
    () => ({ note_ids: selected, include_commitments: includeCommitments, ...draft }),
    [selected, includeCommitments, draft],
  );

  // Later requests win: a slow earlier answer never overwrites the agenda (retry).
  const load = useCallback((): void => {
    const request = ++requestRef.current;
    getAgenda().then(
      (next) => {
        if (request !== requestRef.current) return;
        setAgenda(next);
        setLoadFailed(false);
      },
      () => {
        if (request === requestRef.current) setLoadFailed(true);
      },
    );
  }, []);
  useEffect(load, [load]);

  // The Caderno search (FTS5 on the server): only for a non-empty query. The answer is tagged
  // with its query, so rows show only once they describe what was typed; a failed search keeps
  // the rows that were on screen and says so calmly.
  useEffect(() => {
    if (query === '') return;
    let active = true;
    searchNotes({ q: query, tag: null }).then(
      (notes) => {
        if (active) setAnswer({ query, notes, failed: false });
      },
      () => {
        if (!active) return;
        setAnswer((prev) => ({ query, notes: prev?.notes ?? [], failed: true }));
      },
    );
    return () => {
      active = false;
    };
  }, [query]);
  const answered = answer !== null && answer.query === query ? answer : null;
  const hits = query !== '' && answered !== null ? answered.notes : null;
  const searchFailed = query !== '' && answered !== null && answered.failed;

  /** The selection keeps the order of the taps (the payload's order) and never exceeds the cap. */
  const toggle = useCallback(
    (id: number, checked: boolean) => {
      if (!checked) {
        setTooMany(false);
        setSelected((prev) => prev.filter((x) => x !== id));
        return;
      }
      if (selected.includes(id)) return;
      if (selected.length >= MAX_SHARE_NOTES) {
        setTooMany(true); // the 41st note: the cap of SharePayload, said calmly
        return;
      }
      setTooMany(false);
      setSelected((prev) => (prev.includes(id) ? prev : [...prev, id]));
    },
    [selected],
  );

  const toPreview = useCallback(() => setStep(2), []);

  /** `Editar seleção` from the preview: back to step 1 with the selection and the typed draft kept. */
  const editSelection = useCallback((next: ShareDraft) => {
    setDraft(next);
    setStep(1);
  }, []);

  // The back / Escape callbacks keep their identity: the focus trap re-runs (and re-focuses)
  // whenever `onEscape` changes. The latest step and prop live behind refs written by effects.
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const back = useCallback(() => {
    if (stepRef.current === 2) setStep(1);
    else onCloseRef.current();
  }, []);
  const onEscape = useCallback(() => {
    // A nested confirmation (the consent gate, the revoke confirm) handles its own Escape.
    if (sheetRef.current?.querySelector('[role="alertdialog"]')) return;
    back();
  }, [back]);
  useFocusTrap(sheetRef, true, onEscape);
  // Focus lands on the first control of the step that just appeared.
  useEffect(() => {
    backRef.current?.focus();
  }, [step]);

  const title = step === 1 ? copy.sheetTitle : copy.previewTitle;

  return (
    <div className="vs-root">
      <div className="vs-backdrop" aria-hidden="true" />
      <section
        className="vs-sheet ns"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={sheetRef}
      >
        <div className="ns__top">
          <button type="button" className="ns__back" onClick={back} ref={backRef}>
            {copy.back}
          </button>
          <span className="pill">{copy.privatePill}</span>
        </div>
        <ol className="sh__stepper" aria-label={STEPS.join(' · ')}>
          {STEPS.map((label, index) => (
            <li
              key={label}
              className="sh__step"
              aria-current={index + 1 === step ? 'step' : undefined}
            >
              {label}
            </li>
          ))}
        </ol>
        {step === 1 ? (
          <>
            <div className="ns__body">
              <h2 className="sh__title" id={titleId}>
                {title}
              </h2>
              {agenda === null ? (
                loadFailed ? (
                  <div className="ns__block">
                    <p className="ns__error" role="alert">
                      {copy.status.loadError}
                    </p>
                    <div className="ns__actions">
                      <Button variant="secondary" onClick={load}>
                        {strings.common.retry}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="ns__hint" role="status">
                    {strings.common.loading}
                  </p>
                )
              ) : (
                <ShareSelection
                  agenda={agenda}
                  selected={selected}
                  onToggle={toggle}
                  search={search}
                  onSearch={setSearch}
                  hits={hits}
                  searchFailed={searchFailed}
                  includeCommitments={includeCommitments}
                  onIncludeCommitments={setIncludeCommitments}
                />
              )}
            </div>
            {agenda !== null ? (
              <div className="sh__foot">
                {tooMany ? (
                  <p className="ns__error" role="alert">
                    {copy.status.tooMany}
                  </p>
                ) : null}
                <p className="hint">{copy.neverEnters}</p>
                <Button
                  variant="primary"
                  className="sh__foot-btn"
                  disabled={selected.length === 0}
                  onClick={toPreview}
                >
                  {copy.toPreview}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          // Step 2 (C4–C9): the preview, fetched on entry and after every Editar seleção (T-05-18).
          <div className="ns__body">
            <h2 className="visually-hidden" id={titleId}>
              {title}
            </h2>
            <SharePreview payload={payload} onEditSelection={editSelection} />
          </div>
        )}
      </section>
    </div>
  );
}
