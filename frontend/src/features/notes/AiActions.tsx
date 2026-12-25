import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';

import { organizeText, rewriteText, suggestTags } from '@/features/ai/api';

import { AiActionStatus, ConsentRequiredHint } from './AiActionStatus';
import { useAiAction, type NeedsConsent } from './useAiAction';

/** The backend's `MAX_ORGANIZE_CHARS` (plan 04-01): over it the button explains instead of calling. */
export const AI_ORGANIZE_MAX_CHARS = 6000;

export interface AiActionsProps extends NeedsConsent {
  noteId: number;
  /** The note's clean text, the only thing `✦ Organizar texto` and `✦ Reescrever` send. */
  text: string;
  /** The organized preview: the sheet shows it under this row until Aceitar / Descartar. */
  onPreview: (body: string) => void;
  /** The rewritten preview (Phase 4 polish): the same card in its rewrite mode. */
  onRewrite: (body: string) => void;
  /** The suggested tags: the sheet hands them to the tag block as ghost chips. */
  onTags: (tags: string[]) => void;
}

/**
 * C3: the ✦ action row under the note text — `✦ Organizar texto`, `✦ Reescrever` and
 * `✦ Sugerir tags`. All three are on demand only (AIS-04): nothing runs before a tap, the tap
 * goes through the consent door, and a busy button keeps its size with `aria-busy` and the verb
 * + `…`. Without consent (D-06: declined or revoked) all stay disabled with the Ajustes hint.
 */
export function AiActions({ noteId, text, given, onPreview, onRewrite, onTags }: AiActionsProps) {
  const organize = useAiAction<{ body: string }>();
  const rewrite = useAiAction<{ body: string }>();
  const tags = useAiAction<{ tags: string[] }>();
  const locked = given === false;
  const n = strings.notes;
  const tooLong = text.length > AI_ORGANIZE_MAX_CHARS;

  const runOrganize = async () => {
    if (tooLong) {
      organize.reset();
      return; // the hint below explains; nothing is called
    }
    const next = await organize.run(() => organizeText(noteId, text));
    if (next.status === 'done') onPreview(next.value.body);
  };

  const runRewrite = async () => {
    if (tooLong) {
      rewrite.reset();
      return;
    }
    const next = await rewrite.run(() => rewriteText(noteId, text));
    if (next.status === 'done') onRewrite(next.value.body);
  };

  const runTags = async () => {
    const next = await tags.run(() => suggestTags(noteId));
    if (next.status === 'done') onTags(next.value.tags);
  };

  return (
    <div className="ai-actions" role="group" aria-label={n.aiActionsLabel}>
      <div className="ai-row">
        <Button
          variant="secondary"
          className="ai-actions__btn"
          onClick={() => void runOrganize()}
          disabled={locked || organize.state.status === 'busy'}
          aria-busy={organize.state.status === 'busy' || undefined}
        >
          {organize.state.status === 'busy' ? n.aiOrganizing : n.aiOrganize}
        </Button>
        <Button
          variant="secondary"
          className="ai-actions__btn"
          onClick={() => void runRewrite()}
          disabled={locked || rewrite.state.status === 'busy'}
          aria-busy={rewrite.state.status === 'busy' || undefined}
        >
          {rewrite.state.status === 'busy' ? n.aiRewriting : n.aiRewrite}
        </Button>
        <Button
          variant="secondary"
          className="ai-actions__btn"
          onClick={() => void runTags()}
          disabled={locked || tags.state.status === 'busy'}
          aria-busy={tags.state.status === 'busy' || undefined}
        >
          {tags.state.status === 'busy' ? n.aiTagging : n.aiTags}
        </Button>
      </div>
      <ConsentRequiredHint given={given} />
      {tooLong ? <p className="ns__hint">{n.aiTooLong}</p> : null}
      <AiActionStatus state={organize.state} />
      <AiActionStatus state={rewrite.state} />
      <AiActionStatus state={tags.state} />
    </div>
  );
}
