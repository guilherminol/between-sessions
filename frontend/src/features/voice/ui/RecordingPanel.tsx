import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatClock, interpolate } from '@/lib/format';
import { type UseRecorderResult } from '@/features/voice/lib';

import { Wave } from './Wave';

export interface RecordingPanelProps {
  recorder: UseRecorderResult;
  onFinish: () => void;
  onCancel: () => void;
  headingId: string;
}

/** Sketch 002 A recording state: live dot, serif prompt, wave, timer, pause/finish, safe pill. */
export function RecordingPanel({ recorder, onFinish, onCancel, headingId }: RecordingPanelProps) {
  const [confirming, setConfirming] = useState(false);
  const paused = recorder.state === 'paused';
  const canFinish = recorder.chunkCount >= 1 && recorder.state !== 'starting';
  const limitReached = recorder.lastStopReason === 'limit';

  // The pill is a polite live region: announce the first chunk and then every fifth (derived).
  const announced =
    recorder.chunkCount >= 1
      ? recorder.chunkCount < 5
        ? 1
        : Math.floor(recorder.chunkCount / 5) * 5
      : 0;

  return (
    <div className="vs-panel">
      <div className="vs-label" aria-live="polite" id={headingId}>
        <span className="vs-dot-live" aria-hidden="true" />
        {strings.voice.recording.title}
      </div>
      {limitReached ? <p className="vs-note">{strings.voice.recording.limitReached}</p> : null}
      {recorder.autoPaused ? (
        <p className="vs-note" role="status">
          {strings.voice.recording.autoPaused}
        </p>
      ) : null}
      <p className="vs-prompt">{strings.voice.recording.prompt}</p>
      <Wave levels={recorder.levels} paused={paused} />
      <div
        className="vs-timer"
        role="timer"
        aria-live="off"
        aria-label={strings.voice.recording.timerLabel}
      >
        {formatClock(recorder.elapsedMs)}
      </div>
      <div className="vs-pill-row">
        <span className="vs-safe-pill" aria-live="polite">
          {announced === 1
            ? strings.voice.recording.safePillOne
            : interpolate(strings.voice.recording.safePillOther, { n: announced })}
        </span>
      </div>
      {confirming ? (
        <div
          className="vs-row vs-row--confirm"
          role="group"
          aria-label={strings.voice.recording.discard}
        >
          <p className="vs-note">{strings.voice.recording.discardConfirm}</p>
          <Button variant="danger" onClick={onCancel}>
            {strings.voice.recording.confirmDiscard}
          </Button>
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            {strings.voice.recording.keepRecording}
          </Button>
        </div>
      ) : (
        <>
          <div className="vs-row">
            <Button
              variant="secondary"
              className="vs-flex"
              onClick={paused ? recorder.resume : recorder.pause}
              disabled={recorder.state !== 'recording' && recorder.state !== 'paused'}
            >
              {paused ? strings.voice.recording.resume : strings.voice.recording.pause}
            </Button>
            <Button
              variant="primary"
              className="vs-flex-2"
              disabled={!canFinish}
              onClick={onFinish}
            >
              {strings.voice.recording.finish}
            </Button>
          </div>
          <div className="vs-row vs-row--end">
            <button type="button" className="vs-text-btn" onClick={() => setConfirming(true)}>
              {strings.voice.recording.discard}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
