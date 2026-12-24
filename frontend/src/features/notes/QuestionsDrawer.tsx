import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { askQuestions, providerName } from '@/features/ai/api';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';
import { formatDayMonth } from '@/lib/datetime';

import { DrawerShell } from './DrawerShell';
import { AiActionStatus } from './AiActionStatus';
import { useAiAction, type NeedsConsent } from './useAiAction';

export interface QuestionsDrawerProps extends NeedsConsent {
  noteId: number;
  /** The questions saved on the note (`ai_questions`), null when none yet. */
  saved: string[] | null;
  /** When they were saved (`ai_questions_at`, ISO). */
  savedAt: string | null;
  /** The active provider code, for "geradas por {provider}". */
  provider: string | null;
  onClose: () => void;
  /** The drawer hands the answer to the sheet, which stores it on the local note (D-05). */
  onSaved: (questions: string[], at: string) => void;
}

/**
 * C8: the `✦ Pergunta IA` drawer (D-05, AIS-03). One or two short, open reflective questions,
 * generated only on demand, saved on the note so they can be reread without a new call, with the
 * option to generate new ones. No chat input, ever: on a crisis signal everything gives way to
 * the factual CVV block.
 */
export function QuestionsDrawer({
  noteId,
  saved,
  savedAt,
  provider,
  given,
  onClose,
  onSaved,
}: QuestionsDrawerProps) {
  const [questions, setQuestions] = useState<string[] | null>(saved);
  const [savedAtLocal, setSavedAtLocal] = useState<string | null>(savedAt);
  const ai = useAiAction<{ questions: string[] }>();
  const n = strings.notes;
  const generateRef = useRef<HTMLButtonElement>(null);

  // A focused button that turns `disabled` while busy loses focus to <body>; once the answer
  // lands, focus comes back so Escape (handled inside the drawer) and Tab keep working.
  const busyNow = ai.state.status === 'busy';
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busyNow && document.activeElement === document.body) {
      generateRef.current?.focus();
    }
    wasBusy.current = busyNow;
  }, [busyNow]);

  const generate = async () => {
    const next = await ai.run(() => askQuestions(noteId));
    if (next.status !== 'done') return;
    const at = new Date().toISOString();
    setQuestions(next.value.questions);
    setSavedAtLocal(at);
    onSaved(next.value.questions, at);
  };

  const providerLabel = provider ? providerName(provider) : null;
  const busy = ai.state.status === 'busy';
  const crisis = ai.state.status === 'crisis';

  return (
    <DrawerShell title={n.askTitle} onClose={onClose} className="ns-drawer--ask">
      {crisis ? (
        <AiActionStatus state={ai.state} />
      ) : (
        <div className="q">
          {questions === null ? (
            <>
              <p className="ns__text q__empty">{n.askEmptyBody}</p>
              <p className="ns__hint">{n.askContext}</p>
            </>
          ) : (
            <>
              <ol className="q__list" aria-label={n.askLabel}>
                {questions.map((question) => (
                  <li key={question} className="q__item">
                    {question}
                  </li>
                ))}
              </ol>
              {savedAtLocal ? (
                <p className="q__foot" role="status">
                  {interpolate(n.askSaved, {
                    date: formatDayMonth(new Date(savedAtLocal)),
                    provider: providerLabel ?? '',
                  })}
                </p>
              ) : null}
            </>
          )}
          <AiActionStatus state={ai.state} />
          {given === false ? (
            <p className="ns__hint" role="alert">
              {strings.ai.status.consentRequired}
            </p>
          ) : null}
          <Button
            ref={generateRef}
            variant="secondary"
            className="q__btn"
            onClick={() => void generate()}
            disabled={given === false || busy}
            aria-busy={busy || undefined}
          >
            {busy ? n.askGenerating : questions === null ? n.askGenerate : n.askRegenerate}
          </Button>
        </div>
      )}
    </DrawerShell>
  );
}
