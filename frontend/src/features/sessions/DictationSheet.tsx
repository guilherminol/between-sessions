import { useCallback, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import {
  type RecordingRecord,
  type TranscriptionResponse,
  deleteRecording,
  transcribeRecording,
  useRecorder,
} from '@/features/voice/lib';
import { RecordingPanel } from '@/features/voice/ui/RecordingPanel';
import { useFocusTrap } from '@/features/voice/ui/useFocusTrap';

import '../voice/ui/voice.css';

const copy = strings.sessions.postSession;

const HEADING_ID = 'dictation-heading';

type Phase =
  | { kind: 'recording' }
  | { kind: 'transcribing'; recording: RecordingRecord }
  | { kind: 'error'; recording: RecordingRecord };

export interface DictationSheetProps {
  /** The cleaned transcript; the parent appends it to its textarea. */
  onText: (text: string) => void;
  onClose: () => void;
}

/**
 * Transcribes the finished dictation through the Phase 2 route; the chunks are removed once the
 * text is in use (the recording is never a note here, D-02 deletion rule).
 */
async function transcribe(recording: RecordingRecord): Promise<TranscriptionResponse> {
  const id = recording.id as number;
  const transcript = await transcribeRecording(id);
  await deleteRecording(id);
  return transcript;
}

/**
 * The Phase 2 recorder in a Sketch 002 A bottom sheet (C20): `useRecorder` + `RecordingPanel`
 * untouched — auto-pause when the tab goes hidden and its copy stay. `Concluir e transcrever`
 * → `transcribe(recording)` → `onText(cleaned_text)` and the sheet closes; `Descartar` closes
 * without text; a failed transcription offers Tentar de novo on the same recording.
 */
export function DictationSheet({ onText, onClose }: DictationSheetProps) {
  const recorder = useRecorder();
  const { start, stop, cancel } = recorder;
  const [phase, setPhase] = useState<Phase>({ kind: 'recording' });
  const sheetRef = useRef<HTMLDivElement>(null);
  const lastStopReason = recorder.lastStopReason;
  const lastFinished = recorder.lastFinished;
  const recordingState = recorder.state;

  // Latest callbacks for the promises below (the parent may pass fresh closures on re-render).
  const handlers = useRef({ onText, onClose });
  useEffect(() => {
    handlers.current = { onText, onClose };
  }, [onText, onClose]);

  // Opening: start a new recording (state changes ride on promises, like VoiceSheet).
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void start();
    });
    return () => {
      active = false;
    };
  }, [start]);

  const runTranscription = useCallback(async (recording: RecordingRecord) => {
    setPhase({ kind: 'transcribing', recording });
    try {
      const transcript = await transcribe(recording);
      handlers.current.onText(transcript.cleaned_text);
      handlers.current.onClose();
    } catch {
      setPhase({ kind: 'error', recording }); // chunks kept: Tentar de novo works on the same audio
    }
  }, []);

  // Finishing: Concluir e transcrever, the 10-minute limit, or an external (OS) stop.
  const finishRecording = useCallback(async () => {
    const finished =
      recordingState === 'recording' || recordingState === 'paused' ? await stop() : lastFinished;
    if (finished) await runTranscription(finished);
  }, [recordingState, stop, lastFinished, runTranscription]);

  useEffect(() => {
    if (phase.kind !== 'recording') return;
    if ((lastStopReason === 'limit' || lastStopReason === 'external') && lastFinished) {
      // The engine stopped by itself: transcribe what we have.
      Promise.resolve().then(() => void finishRecording());
    }
  }, [phase.kind, lastStopReason, lastFinished, finishRecording]);

  const discard = useCallback(async () => {
    await cancel();
    handlers.current.onClose();
  }, [cancel]);

  const discardAfterError = useCallback(async () => {
    if (phase.kind !== 'error') return;
    await deleteRecording(phase.recording.id as number);
    handlers.current.onClose();
  }, [phase]);

  // Escape: only from the error state (a recording in flight is never dropped by a key). The
  // trap's escape handler stays stable so the trap never re-focuses the sheet mid-recording.
  const escapeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    escapeRef.current = () => {
      if (phase.kind === 'error') void discardAfterError();
    };
  }, [phase, discardAfterError]);
  const onEscape = useCallback(() => escapeRef.current(), []);
  useFocusTrap(sheetRef, true, onEscape);

  return (
    <div className="vs-root">
      <div className="vs-backdrop" aria-hidden="true" />
      <div
        ref={sheetRef}
        className="vs-sheet dictating-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={HEADING_ID}
      >
        <div className="vs-handle" aria-hidden="true" />
        {phase.kind === 'error' ? (
          <div className="vs-panel">
            <p className="vs-note" role="alert">
              {copy.dictationError}
            </p>
            <div className="vs-row">
              <Button variant="danger" onClick={() => void discardAfterError()}>
                {strings.voice.transcribing.discard}
              </Button>
              <Button
                variant="primary"
                className="vs-flex-2"
                onClick={() => void runTranscription(phase.recording)}
              >
                {strings.sessions.retry}
              </Button>
            </div>
          </div>
        ) : phase.kind === 'transcribing' ? (
          <div className="vs-panel" aria-busy="true">
            <p className="vs-prompt">{strings.voice.transcribing.title}</p>
            <p className="vs-note">{strings.voice.transcribing.body}</p>
          </div>
        ) : recorder.error ? (
          <div className="vs-panel">
            <p className="vs-note" role="alert">
              {recorder.error === 'permission'
                ? strings.voice.recording.permissionDenied
                : recorder.error === 'unsupported'
                  ? strings.voice.button.unsupported
                  : strings.voice.recording.genericError}
            </p>
            <div className="vs-row">
              <Button variant="secondary" onClick={onClose}>
                {strings.voice.recording.close}
              </Button>
            </div>
          </div>
        ) : (
          <RecordingPanel
            recorder={recorder}
            headingId={HEADING_ID}
            onFinish={() => void finishRecording()}
            onCancel={() => void discard()}
          />
        )}
      </div>
    </div>
  );
}
