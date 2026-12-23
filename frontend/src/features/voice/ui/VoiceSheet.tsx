import { useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import {
  type RecordingRecord,
  type TranscriptionResponse,
  deleteRecording,
  getRecording,
  patchRecording,
  recover,
  takeResult,
  useRecorder,
} from '@/features/voice/lib';

import './voice.css';
import { ProviderBadge } from './ProviderBadge';
import { RecordingPanel } from './RecordingPanel';
import { ReviewPanel, type ReviewInput, type ReviewTag } from './ReviewPanel';
import { useFocusTrap } from './useFocusTrap';

export interface SaveVoiceInput extends ReviewInput {
  recording: RecordingRecord;
  transcript: TranscriptionResponse;
}

/** What the parent decided about the recording after saving (D-02 deletion rules). */
export interface SaveVoiceOutcome {
  /** True when the phone may delete the recording and its chunks now. */
  deleteRecording: boolean;
}

export interface VoiceSheetProps {
  open: boolean;
  onClose: () => void;
  provider: string | null;
  /** Open straight into the transcribing state for this recording (recovery banner). */
  recoverId?: number | null;
  existingTags: ReviewTag[];
  onSave: (input: SaveVoiceInput) => Promise<SaveVoiceOutcome>;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'recording' }
  | { kind: 'transcribing'; recording: RecordingRecord }
  | {
      kind: 'transcribe-error';
      recording: RecordingRecord;
      error: 'network' | 'timeout' | 'generic';
    }
  | { kind: 'empty'; recording: RecordingRecord }
  | { kind: 'review'; recording: RecordingRecord; transcript: TranscriptionResponse };

const HEADING_ID = 'voice-sheet-heading';

/**
 * The Sketch 002 A bottom sheet over the Inbox: recording → transcribing → review.
 * Owns the state machine; the engine (plan 02-02) owns the microphone and the stores.
 */
export function VoiceSheet({
  open,
  onClose,
  provider,
  recoverId,
  existingTags,
  onSave,
}: VoiceSheetProps) {
  const recorder = useRecorder();
  const { start: startRec, stop: stopRec, cancel: cancelRec } = recorder;
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const lastFinished = recorder.lastFinished;
  const lastStopReason = recorder.lastStopReason;
  const recordingState = recorder.state;

  const runTranscription = useCallback(async (recording: RecordingRecord) => {
    setPhase({ kind: 'transcribing', recording });
    try {
      // Through the single-flight queue: joins an upload the background retry already started,
      // or picks up a transcript that arrived while the sheet was closed.
      const transcript =
        takeResult(recording.id as number) ?? (await recover(recording.id as number));
      setPhase({ kind: 'review', recording, transcript });
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status === 422 &&
        err.message.includes('empty transcript')
      ) {
        setPhase({ kind: 'empty', recording });
        return;
      }
      const error =
        err instanceof ApiError && err.status === 0
          ? 'network'
          : err instanceof ApiError && err.status === 504
            ? 'timeout'
            : 'generic';
      setPhase({ kind: 'transcribe-error', recording, error });
    }
  }, []);

  const startRecording = useCallback(() => {
    setConfirmingDiscard(false);
    setPhase({ kind: 'recording' });
    void startRec();
  }, [startRec]);

  // Opening: recover a given recording, or start a new one (state changes ride on promises).
  useEffect(() => {
    if (!open) return;
    let active = true;
    if (recoverId) {
      getRecording(recoverId).then(
        (row) => {
          if (active && row) void runTranscription(row);
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }
    Promise.resolve().then(() => {
      if (active) startRecording();
    });
    return () => {
      active = false;
    };
  }, [open, recoverId, runTranscription, startRecording]);

  // Finishing: Concluir e transcrever, the 10-minute limit, or an external (OS) stop.
  const finishRecording = useCallback(async () => {
    const finished =
      recordingState === 'recording' || recordingState === 'paused'
        ? await stopRec()
        : lastFinished;
    if (finished) await runTranscription(finished);
  }, [recordingState, stopRec, lastFinished, runTranscription]);

  useEffect(() => {
    if (phase.kind !== 'recording') return;
    if ((lastStopReason === 'limit' || lastStopReason === 'external') && lastFinished) {
      // The engine stopped by itself (10-minute limit or an OS kill): transcribe what we have.
      Promise.resolve().then(() => void finishRecording());
    }
  }, [phase.kind, lastStopReason, lastFinished, finishRecording]);

  const closeSheet = useCallback(() => {
    setConfirmingDiscard(false);
    onClose();
  }, [onClose]);

  /** Closing while a transcript is unsaved keeps the recording for the recovery banner. */
  const handleClose = useCallback(async () => {
    if (phase.kind === 'review' || phase.kind === 'empty' || phase.kind === 'transcribe-error') {
      await patchRecording(phase.recording.id as number, { state: 'ready' });
    }
    closeSheet();
  }, [phase, closeSheet]);

  // Escape: only when nothing is being recorded or uploaded (a recording is never dropped by a key).
  const onEscape = useCallback(() => {
    if (phase.kind === 'review' || phase.kind === 'empty' || phase.kind === 'transcribe-error') {
      void handleClose();
    }
  }, [phase, handleClose]);

  useFocusTrap(sheetRef, open, onEscape);

  const discardAndClose = async (recording: RecordingRecord) => {
    await deleteRecording(recording.id as number);
    closeSheet();
  };

  if (!open) return null;

  const heading =
    phase.kind === 'transcribing'
      ? strings.voice.transcribing.title
      : phase.kind === 'review'
        ? strings.voice.review.previewLabel
        : strings.voice.recording.title;

  return (
    <div className="vs-root">
      <div className="vs-backdrop" aria-hidden="true" />
      <div
        className="vs-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={HEADING_ID}
        ref={sheetRef}
      >
        <div className="vs-handle" aria-hidden="true" />
        <div className="vs-head">
          <h2 className="vs-heading" id={HEADING_ID} aria-live="polite">
            {heading}
          </h2>
          <ProviderBadge provider={provider} />
        </div>

        {phase.kind === 'recording' || phase.kind === 'idle' ? (
          recorder.error ? (
            <div className="vs-panel">
              <p className="vs-note" role="alert">
                {recorder.error === 'permission'
                  ? strings.voice.recording.permissionDenied
                  : recorder.error === 'unsupported'
                    ? strings.voice.button.unsupported
                    : strings.voice.recording.genericError}
              </p>
              <div className="vs-row">
                <Button variant="secondary" onClick={closeSheet}>
                  {strings.voice.recording.close}
                </Button>
              </div>
            </div>
          ) : (
            <RecordingPanel
              recorder={recorder}
              headingId={HEADING_ID}
              onFinish={() => void finishRecording()}
              onCancel={() => void cancelRec().then(closeSheet)}
            />
          )
        ) : null}

        {phase.kind === 'transcribing' ? (
          <div className="vs-panel" aria-busy="true">
            <p className="vs-prompt">{strings.voice.transcribing.title}</p>
            <p className="vs-note">{strings.voice.transcribing.body}</p>
            <div className="vs-row">
              <Button variant="primary" className="vs-flex-2" disabled>
                {strings.voice.transcribing.title}
              </Button>
            </div>
          </div>
        ) : null}

        {phase.kind === 'transcribe-error' ? (
          <div className="vs-panel">
            <p className="vs-note" role="alert">
              {phase.error === 'network'
                ? strings.voice.transcribing.network
                : phase.error === 'timeout'
                  ? strings.voice.transcribing.timeout
                  : strings.voice.transcribing.error}
            </p>
            {confirmingDiscard ? (
              <div
                className="vs-row vs-row--confirm"
                role="group"
                aria-label={strings.voice.transcribing.discard}
              >
                <p className="vs-note">{strings.voice.transcribing.discardConfirm}</p>
                <Button variant="danger" onClick={() => void discardAndClose(phase.recording)}>
                  {strings.voice.transcribing.discard}
                </Button>
                <Button variant="secondary" onClick={() => setConfirmingDiscard(false)}>
                  {strings.voice.recording.keepRecording}
                </Button>
              </div>
            ) : (
              <div className="vs-row">
                <Button variant="secondary" onClick={() => setConfirmingDiscard(true)}>
                  {strings.voice.transcribing.discard}
                </Button>
                <Button
                  variant="primary"
                  className="vs-flex-2"
                  onClick={() => void runTranscription(phase.recording)}
                >
                  {strings.voice.transcribing.retry}
                </Button>
              </div>
            )}
          </div>
        ) : null}

        {phase.kind === 'empty' ? (
          <div className="vs-panel">
            <p className="vs-note" role="alert">
              {strings.voice.review.emptyTranscript}
            </p>
            <div className="vs-row">
              <Button
                variant="primary"
                className="vs-flex-2"
                onClick={() =>
                  void deleteRecording(phase.recording.id as number).then(startRecording)
                }
              >
                {strings.voice.review.reRecord}
              </Button>
            </div>
          </div>
        ) : null}

        {phase.kind === 'review' ? (
          <ReviewPanel
            transcript={phase.transcript}
            existingTags={existingTags}
            onSave={async (input) => {
              const outcome = await onSave({
                ...input,
                recording: phase.recording,
                transcript: phase.transcript,
              });
              if (outcome.deleteRecording) await deleteRecording(phase.recording.id as number);
              closeSheet();
            }}
            onReRecord={() =>
              void deleteRecording(phase.recording.id as number).then(startRecording)
            }
            onClose={() => void handleClose()}
          />
        ) : null}
      </div>
    </div>
  );
}
