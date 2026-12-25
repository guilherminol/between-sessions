import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatRelativeDay } from '@/lib/datetime';
import { TagEditor, type ReviewTag } from '@/features/voice/ui/TagEditor';
import { useFocusTrap } from '@/features/voice/ui/useFocusTrap';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { useAiConsent } from '@/features/ai/useAiConsent';

import { type Note } from './api';
import { AiActions } from './AiActions';
import { AudioPlayer } from './AudioPlayer';
import { ConfirmBlock } from './ConfirmBlock';
import { ConnectDrawer } from './ConnectDrawer';
import { ConnectionsBlock } from './ConnectionsBlock';
import { OrganizePreview, type PreviewMode } from './OrganizePreview';
import { OriginalDrawer } from './OriginalDrawer';
import { PatternRadar } from './PatternRadar';
import { QuestionsDrawer } from './QuestionsDrawer';
import { RawDrawer } from './RawDrawer';
import { StatusMenu } from './StatusMenu';
import { TagSuggestions } from './TagSuggestions';
import { useAutoGrow } from './useAutoGrow';
import { useConnections, useNote } from './useNote';

import '../voice/ui/voice.css';
import './notes.css';

const HEADING_ID = 'note-sheet-heading';
const TITLE_ID = 'note-sheet-title';
const TITLE_MAX = 80;
const BODY_MAX = 20_000;

/**
 * The drawers of the bottom bar (C15, C8, Phase 4 polish): the raw transcript, the connections,
 * the AI questions and the kept original of a typed note.
 */
type DrawerKind = 'raw' | 'connect' | 'ask' | 'original';

/**
 * The sheet-session AI state of one note (Phase 4): preview (organized or rewritten), the
 * suggested tags, the last ✦ notice and the "original restored" notice.
 */
interface AiDraft {
  id: number;
  preview: string | null;
  previewMode: PreviewMode;
  tagSuggestions: string[] | null;
  notice: string | null;
  restored: boolean;
}

export interface NoteSheetProps {
  noteId: number;
  /** The owner's tags (`GET /api/tags`), for the chip groups of `TagEditor`. */
  existingTags: ReviewTag[];
  onClose: () => void;
  /** Called with the id after `DELETE /api/notes/{id}` answered; the parent unmounts the sheet. */
  onDeleted: (noteId: number) => void;
  /** Opens another note in the same sheet (a connection from the drawer). */
  onOpenNote?: (noteId: number) => void;
}

interface EditNoteFormProps {
  note: Note;
  saving: boolean;
  failed: boolean;
  onSave: (title: string, body: string) => Promise<void>;
  onCancel: () => void;
}

/** C10: two textareas over the clean title and body; the raw transcript has no field here. */
function EditNoteForm({ note, saving, failed, onSave, onCancel }: EditNoteFormProps) {
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(titleRef, title);
  useAutoGrow(bodyRef, body);
  const canSave = title.trim().length > 0 && body.trim().length > 0 && !saving;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSave) void onSave(title, body);
  };

  return (
    <form className="ns__edit" onSubmit={submit} aria-busy={saving}>
      <label className="ns__label" htmlFor={`${TITLE_ID}-input`}>
        {strings.notes.titleLabel}
      </label>
      <textarea
        id={`${TITLE_ID}-input`}
        ref={titleRef}
        className="ns__input ns__input-title"
        value={title}
        maxLength={TITLE_MAX}
        rows={1}
        onChange={(event) => setTitle(event.target.value)}
      />
      <label className="ns__label" htmlFor="note-sheet-body">
        {strings.notes.bodyLabel}
      </label>
      <textarea
        id="note-sheet-body"
        ref={bodyRef}
        className="ns__input ns__input-body"
        value={body}
        maxLength={BODY_MAX}
        rows={6}
        onChange={(event) => setBody(event.target.value)}
      />
      {failed ? (
        <p className="ns__error" role="alert">
          {strings.notes.saveError}
        </p>
      ) : null}
      <div className="ns__actions">
        <Button variant="secondary" onClick={onCancel} disabled={saving}>
          {strings.notes.cancel}
        </Button>
        <Button variant="primary" className="vs-flex-2" type="submit" disabled={!canSave}>
          {saving ? strings.notes.saving : strings.notes.save}
        </Button>
      </div>
    </form>
  );
}

/**
 * C8: the Folha da Nota as a full-height bottom sheet (`vs-root` / `vs-backdrop` / `vs-sheet`
 * from voice.css) that traps focus, closes on Voltar and Escape (never while a request is in
 * flight) and returns focus to the opener.
 */
export function NoteSheet({
  noteId,
  existingTags,
  onClose,
  onDeleted,
  onOpenNote,
}: NoteSheetProps) {
  const { note, tags, loading, error, update, remove, refresh, merge } = useNote(noteId);
  const {
    connections,
    loading: connectionsLoading,
    failed: connectionsFailed,
    reload: reloadConnections,
  } = useConnections(noteId);
  const [editTarget, setEditTarget] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [editFailed, setEditFailed] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [drawer, setDrawer] = useState<DrawerKind | null>(null);
  // Phase 4 (contained AI): the organize preview, the tag suggestions and the ✦ notice belong
  // to one note — tagged with its id like `useNote`, so another note in the same sheet starts
  // from a clean state without an effect.
  const ai = useAiConsent();
  const [aiDraft, setAiDraft] = useState<AiDraft | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const editing = editTarget === noteId;
  const confirmingDelete = deleteTarget === noteId;
  const draft = aiDraft?.id === noteId ? aiDraft : null;
  const preview = draft?.preview ?? null;
  const previewMode = draft?.previewMode ?? 'organize';
  const tagSuggestions = draft?.tagSuggestions ?? null;
  const aiNotice = draft?.notice ?? null;
  const restored = draft?.restored === true;
  const patchDraft = (patch: Partial<AiDraft>) =>
    setAiDraft((prev) => ({
      id: noteId,
      preview: null,
      previewMode: 'organize',
      tagSuggestions: null,
      notice: null,
      restored: false,
      ...prev,
      ...patch,
    }));
  /** The original of a typed note: kept by the server before the first AI accept (Phase 4 polish). */
  const originalBody =
    note !== null && note.raw_transcript === null && note.original_body !== null
      ? note.original_body
      : null;
  // Whether the last Aceitar made the server keep the original: the notice names where it went.
  const keptOriginal = useRef(false);

  // The close/Escape callbacks must keep their identity: the focus trap resets focus whenever
  // `onEscape` changes. Both refuse while a save or a deletion is in flight; the latest prop,
  // the busy flag and the open drawer live behind plain refs written from effects (never read
  // during render).
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(false);
  const drawerRef = useRef<DrawerKind | null>(null);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    busyRef.current = saving || deleting;
  }, [saving, deleting]);
  useEffect(() => {
    drawerRef.current = drawer;
  }, [drawer]);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const requestClose = useCallback(() => {
    if (busyRef.current) return;
    onCloseRef.current();
  }, []);
  const onEscape = useCallback(() => {
    if (busyRef.current) return;
    // A nested surface (menu, confirmation) handles its own Escape; a drawer does too when
    // focus is inside it — this covers a backdrop tap that left focus nowhere.
    if (sheetRef.current?.querySelector('[role="menu"], [role="alertdialog"]')) return;
    if (drawerRef.current !== null) {
      setDrawer(null);
      return;
    }
    onCloseRef.current();
  }, []);
  useFocusTrap(sheetRef, true, onEscape);

  /** One request, one outcome: a failure shows the save copy instead of throwing. */
  const run = useCallback(async (request: () => Promise<unknown>) => {
    setActionFailed(false);
    setAiDraft((prev) => (prev === null ? prev : { ...prev, restored: false }));
    try {
      await request();
    } catch {
      setActionFailed(true);
    }
  }, []);

  const save = async (title: string, body: string) => {
    setSaving(true);
    setEditFailed(false);
    setAiDraft((prev) => (prev === null ? prev : { ...prev, restored: false }));
    try {
      await update({ title, body });
      setEditTarget(null);
    } catch {
      setEditFailed(true); // the textareas keep the edits
    } finally {
      setSaving(false);
    }
  };

  /** C14: the confirmation's Excluir; the parent unmounts the sheet through `onDeleted`. */
  const removeNote = async () => {
    setDeleting(true);
    setDeleteFailed(false);
    try {
      await remove();
      onDeleted(noteId);
    } catch {
      setDeleteFailed(true);
    } finally {
      setDeleting(false);
    }
  };

  /**
   * `Aceitar` of the preview (organize or rewrite): the Phase 3 PATCH with `body` and the
   * snapshot flag (D-04, Phase 4 polish) — the server keeps the typed note's first version once
   * and never touches `raw_transcript`. Rethrows so the preview keeps its draft.
   */
  const acceptPreview = async (body: string) => {
    setActionFailed(false);
    setAiDraft((prev) => (prev === null ? prev : { ...prev, restored: false }));
    const next = await update({ body, preserve_original: true });
    keptOriginal.current = next.original_body !== null;
  };

  /** `Restaurar original`: the kept text becomes `body` again; the snapshot itself stays. */
  const restoreOriginal = async () => {
    if (originalBody === null) return;
    await update({ body: originalBody });
    patchDraft({ notice: null, restored: true }); // one status at a time (the e2e caught two)
  };

  /** A connection tapped in the drawer: the same sheet shows that note from its clean state. */
  const openNote = (otherId: number) => {
    setDrawer(null);
    setEditTarget(null);
    setDeleteTarget(null);
    setActionFailed(false);
    onOpenNote?.(otherId);
  };

  const back = (
    <button
      type="button"
      className="ns__back"
      onClick={requestClose}
      disabled={saving || deleting}
      title={editing ? strings.notes.backDiscardsTitle : undefined}
    >
      <span aria-hidden="true">‹ </span>
      {strings.notes.back}
    </button>
  );

  return (
    <div className="vs-root">
      <div className="vs-backdrop" aria-hidden="true" />
      <div
        className="vs-sheet ns"
        role="dialog"
        aria-modal="true"
        aria-labelledby={HEADING_ID}
        ref={sheetRef}
      >
        <h2 className="visually-hidden" id={HEADING_ID}>
          {strings.notes.title}
        </h2>
        <div className="ns__top">
          {back}
          {note ? (
            <span className="ns__meta">
              {formatRelativeDay(note.occurred_at)} ·{' '}
              {note.source === 'voice' ? strings.notes.sourceVoice : strings.notes.sourceText}
            </span>
          ) : null}
          {note ? (
            <StatusMenu
              value={note.status}
              onChange={(next) => void run(() => update({ status: next }))}
            />
          ) : null}
        </div>

        <div className="ns__body">
          {loading ? (
            <p className="ns__hint" role="status">
              {strings.common.loading}
            </p>
          ) : null}

          {error ? (
            <div className="ns__block">
              <p className="ns__error" role="alert">
                {strings.common.errors.generic}
              </p>
              <div className="ns__actions">
                <Button variant="secondary" onClick={refresh}>
                  {strings.common.retry}
                </Button>
              </div>
            </div>
          ) : null}

          {actionFailed ? (
            <p className="ns__error" role="alert">
              {strings.notes.saveError}
            </p>
          ) : null}

          {note && editing ? (
            <EditNoteForm
              key={note.id}
              note={note}
              saving={saving}
              failed={editFailed}
              onSave={save}
              onCancel={() => setEditTarget(null)}
            />
          ) : null}

          {note && !editing ? (
            <>
              <h3 className="ns__title" id={TITLE_ID}>
                {note.title}
              </h3>
              <p className="ns__text">{note.body}</p>
              <div className="ns__actions ns__actions--start">
                <Button variant="secondary" onClick={() => setEditTarget(noteId)}>
                  {strings.notes.edit}
                </Button>
              </div>
              {/* Phase 4 (D-04): on demand only; the preview is the only door to `body`. */}
              <AiActions
                noteId={note.id}
                text={note.body}
                given={ai.given}
                onPreview={(body) =>
                  patchDraft({ notice: null, preview: body, previewMode: 'organize' })
                }
                onRewrite={(body) =>
                  patchDraft({ notice: null, preview: body, previewMode: 'rewrite' })
                }
                onTags={(tags) => patchDraft({ tagSuggestions: tags })}
              />
              {preview !== null ? (
                <OrganizePreview
                  key={`${previewMode}-${preview}`}
                  initial={preview}
                  mode={previewMode}
                  keepsOriginal={note.source === 'text'}
                  onAccept={(body) => acceptPreview(body)}
                  onClose={(result) =>
                    patchDraft({
                      preview: null,
                      notice:
                        result === 'accepted'
                          ? keptOriginal.current
                            ? strings.notes.aiAcceptedOriginal
                            : strings.notes.aiAccepted
                          : strings.notes.aiDiscarded,
                    })
                  }
                />
              ) : null}
              {aiNotice ? (
                <p className="ns__hint" role="status">
                  {aiNotice}
                </p>
              ) : null}
              {restored ? (
                <p className="ns__hint" role="status">
                  {strings.notes.originalRestored}
                </p>
              ) : null}
            </>
          ) : null}

          {note ? (
            <TagEditor
              selected={tags}
              existingTags={existingTags}
              onChange={(next) => void run(() => update({ tags: next }))}
            />
          ) : null}
          {note && tagSuggestions !== null ? (
            <TagSuggestions
              suggestions={tagSuggestions}
              selected={tags}
              onAdd={(tag) => void run(() => update({ tags: [...tags, tag] }))}
              onDismiss={() => patchDraft({ tagSuggestions: null })}
            />
          ) : null}

          {note?.has_audio ? (
            <AudioPlayer noteId={note.id} onErased={() => merge({ has_audio: false })} />
          ) : null}

          {/* Phase 4 (D-03): the hybrid radar — local lines on open, the synthesis on demand. */}
          {note ? (
            <PatternRadar
              key={`radar-${note.id}`}
              noteId={note.id}
              given={ai.given}
              onOpenNote={onOpenNote}
            />
          ) : null}

          {note ? (
            <ConnectionsBlock
              noteId={note.id}
              connections={connections}
              loading={connectionsLoading}
              failed={connectionsFailed}
              onChange={reloadConnections}
            />
          ) : null}

          {note ? (
            <div className="ns__block ns__block--delete">
              {confirmingDelete ? (
                <ConfirmBlock
                  title={strings.notes.deleteNote}
                  body={note.has_audio ? strings.notes.deleteBodyAudio : strings.notes.deleteBody}
                  confirmLabel={strings.notes.deleteConfirm}
                  cancelLabel={strings.notes.cancel}
                  onConfirm={() => void removeNote()}
                  onCancel={() => {
                    if (!deleting) setDeleteTarget(null);
                  }}
                  busy={deleting}
                  error={deleteFailed ? strings.notes.deleteError : undefined}
                />
              ) : (
                <button
                  type="button"
                  className="ns__text-btn ns__text-btn--danger"
                  onClick={() => setDeleteTarget(noteId)}
                >
                  {strings.notes.deleteNote}
                </button>
              )}
            </div>
          ) : null}
        </div>

        {note ? (
          <div className="ns__bar" role="toolbar">
            <button type="button" className="ns__bar-btn" onClick={() => setDrawer('raw')}>
              <i className="ns__bar-glyph" aria-hidden="true">
                ≡
              </i>
              {strings.notes.barRaw}
            </button>
            <button type="button" className="ns__bar-btn" onClick={() => setDrawer('connect')}>
              <i className="ns__bar-glyph" aria-hidden="true">
                ＋
              </i>
              {strings.notes.barConnect}
            </button>
            {/* Phase 4 (D-05): the ✦ Pergunta IA drawer; off once consent was declined. */}
            <button
              type="button"
              className="ns__bar-btn"
              onClick={() => setDrawer('ask')}
              disabled={ai.given === false}
            >
              <i className="ns__bar-glyph" aria-hidden="true">
                ✦
              </i>
              {strings.notes.barAsk}
            </button>
            {/* Phase 4 polish: only a typed note the AI changed has a kept original to show. */}
            {originalBody !== null ? (
              <button type="button" className="ns__bar-btn" onClick={() => setDrawer('original')}>
                <i className="ns__bar-glyph" aria-hidden="true">
                  ↺
                </i>
                {strings.notes.barOriginal}
              </button>
            ) : null}
          </div>
        ) : null}

        {drawer === 'raw' && note ? (
          <RawDrawer raw={note.raw_transcript} onClose={closeDrawer} />
        ) : null}
        {drawer === 'original' && originalBody !== null ? (
          <OriginalDrawer
            key={`original-${noteId}`}
            original={originalBody}
            onClose={closeDrawer}
            onRestore={restoreOriginal}
          />
        ) : null}
        {drawer === 'connect' && note ? (
          <ConnectDrawer
            noteId={note.id}
            connections={connections}
            onClose={closeDrawer}
            onChange={reloadConnections}
            onOpenNote={openNote}
            given={ai.given}
          />
        ) : null}
        {drawer === 'ask' && note ? (
          <QuestionsDrawer
            key={note.id}
            noteId={note.id}
            saved={note.ai_questions}
            savedAt={note.ai_questions_at}
            provider={ai.status?.provider ?? null}
            given={ai.given}
            onClose={closeDrawer}
            onSaved={(questions, at) => merge({ ai_questions: questions, ai_questions_at: at })}
          />
        ) : null}
        {/* Phase 4 (D-06): the highlighted consent, opened by the first ✦ tap of this sheet. */}
        <ConsentGate />
      </div>
    </div>
  );
}
