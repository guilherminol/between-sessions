import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { type LocalPattern, localPatterns, synthesizePattern } from '@/features/ai/api';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { AiActionStatus } from './AiActionStatus';
import { useAiAction, type NeedsConsent } from './useAiAction';

export interface PatternRadarProps extends NeedsConsent {
  noteId: number;
  /** Opens a related note in the same sheet (the `ver` link and the note titles). */
  onOpenNote?: (noteId: number) => void;
}

type LocalState = { status: 'loading' } | { status: 'ready'; local: LocalPattern[] };

/**
 * C6: the hybrid pattern radar (D-03, AGD-06). The local recurrences come from SQL on open —
 * free, always visible, with links to the notes and no consent needed; `✦ Sintetizar padrão` is
 * the only AI call and adds one serif synthesis with the related notes for this sheet session
 * only (it disappears when the sheet closes).
 */
export function PatternRadar({ noteId, given, onOpenNote }: PatternRadarProps) {
  const [local, setLocal] = useState<LocalState>({ status: 'loading' });
  const ai = useAiAction<{
    local: LocalPattern[];
    synth: string;
    note_ids: number[];
    related: Array<{ id: number; title: string }>;
  }>();
  const n = strings.notes;

  useEffect(() => {
    let active = true;
    localPatterns(noteId).then(
      (outcome) => {
        if (active) {
          setLocal({
            status: 'ready',
            local: outcome.ok ? outcome.value.local : [],
          });
        }
      },
      () => {
        if (active) setLocal({ status: 'ready', local: [] });
      },
    );
    return () => {
      active = false;
    };
  }, [noteId]);

  const synthesize = async () => {
    await ai.run(() => synthesizePattern(noteId));
  };

  const lines = local.status === 'ready' ? local.local : [];
  const busy = ai.state.status === 'busy';

  return (
    <section className="ns__block radar" aria-label={n.radarTitle}>
      <div className="sug__head">
        <h4 className="ns__label">{n.radarTitle}</h4>
        <Button
          variant="secondary"
          className="radar__btn"
          onClick={() => void synthesize()}
          disabled={given === false || busy}
          aria-busy={busy || undefined}
        >
          {busy ? n.radarSynthesizing : n.radarSynthesize}
        </Button>
      </div>
      {given === false ? (
        <p className="ns__hint" role="alert">
          {strings.ai.status.consentRequired}
        </p>
      ) : null}
      <AiActionStatus state={ai.state}>
        {ai.state.status === 'done' ? (
          <>
            <p className="radar__synth">{ai.state.value.synth}</p>
            {ai.state.value.related.length > 0 ? (
              <p className="radar__links">
                <span>{n.radarRelated}</span>
                {ai.state.value.related.map((ref) => (
                  <button
                    key={ref.id}
                    type="button"
                    className="radar__link"
                    aria-label={interpolate(n.radarOpenNote, { title: ref.title })}
                    onClick={() => onOpenNote?.(ref.id)}
                  >
                    {ref.title}
                  </button>
                ))}
              </p>
            ) : null}
          </>
        ) : null}
      </AiActionStatus>
      {local.status === 'ready' && lines.length === 0 ? (
        <p className="ns__hint">{n.radarNothing}</p>
      ) : null}
      {lines.length > 0 ? (
        <ul className="radar__list" aria-label={n.radarLocalLabel}>
          {lines.map((line) => (
            <li key={`${line.kind}:${line.tag}`} className="radar__line">
              {line.kind === 'tag' ? (
                <>
                  <b>{line.tag}</b>
                  <span>
                    {line.count === 1
                      ? interpolate(n.radarTagWeeksOne, {
                          tag: '',
                          n: line.count,
                          weeks: line.weeks,
                        })
                      : interpolate(n.radarTagWeeksOther, {
                          tag: '',
                          n: line.count,
                          weeks: line.weeks,
                        })}
                  </span>
                  {line.notes[0] ? (
                    <button
                      type="button"
                      className="radar__link"
                      aria-label={interpolate(n.radarOpenNote, { title: line.notes[0].title })}
                      onClick={() => onOpenNote?.(line.notes[0]!.id)}
                    >
                      {n.radarSee}
                    </button>
                  ) : null}
                </>
              ) : (
                <>
                  <b>
                    {line.count === 1
                      ? interpolate(n.radarLinkedToOne, { n: line.count })
                      : interpolate(n.radarLinkedToOther, { n: line.count })}
                  </b>
                  {line.notes.map((ref) => (
                    <button
                      key={ref.id}
                      type="button"
                      className="radar__link"
                      aria-label={interpolate(n.radarOpenNote, { title: ref.title })}
                      onClick={() => onOpenNote?.(ref.id)}
                    >
                      {ref.title}
                    </button>
                  ))}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
