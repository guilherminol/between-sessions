import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import type { TranscriptionResponse } from '@/features/voice/lib';

import { readKeepAudioPreference, writeKeepAudioPreference } from './keepAudioPreference';
import { TagEditor, type ReviewTag } from './TagEditor';

export type { ReviewTag };

export interface ReviewInput {
  body: string;
  tags: string[];
  keepAudio: boolean;
}

export interface ReviewPanelProps {
  transcript: TranscriptionResponse;
  existingTags: ReviewTag[];
  onSave: (input: ReviewInput) => Promise<void>;
  onReRecord: () => void;
  onClose: () => void;
}

/** Sketch 002 A review: Prévia + provider badge, editable clean text, raw toggle, tags, keep-audio. */
export function ReviewPanel({
  transcript,
  existingTags,
  onSave,
  onReRecord,
  onClose,
}: ReviewPanelProps) {
  const [body, setBody] = useState(transcript.cleaned_text);
  const [rawOpen, setRawOpen] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [keepAudio, setKeepAudio] = useState(readKeepAudioPreference);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<'generic' | null>(null);
  const [confirmingReRecord, setConfirmingReRecord] = useState(false);
  const canSave = body.trim().length > 0 && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ body, tags, keepAudio });
    } catch (err) {
      if (err instanceof ApiError && err.status !== 0) setError('generic');
      else throw err;
    } finally {
      setSaving(false);
    }
  };

  const hintId = 'vs-keep-audio-hint';

  return (
    <div className="vs-panel vs-review">
      <div className="vs-label vs-label--accent">{strings.voice.review.previewLabel}</div>
      <label className="vs-field-label" htmlFor="vs-clean">
        {strings.voice.review.cleanLabel}
      </label>
      <textarea
        id="vs-clean"
        className="vs-clean"
        value={body}
        rows={Math.min(10, Math.max(3, body.split('\n').length))}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="vs-row vs-row--between">
        <button
          type="button"
          className="vs-text-btn"
          aria-expanded={rawOpen}
          aria-controls="raw-transcript"
          onClick={() => setRawOpen((v) => !v)}
        >
          {rawOpen ? strings.voice.review.rawHide : strings.voice.review.rawShow}
        </button>
      </div>
      {rawOpen ? (
        <div id="raw-transcript" className="vs-raw">
          <strong>{strings.voice.review.rawHeading}</strong>
          <p>{transcript.raw_transcript}</p>
        </div>
      ) : null}

      <TagEditor selected={tags} onChange={setTags} existingTags={existingTags} />

      <div className="vs-keep">
        <button
          type="button"
          role="switch"
          className="vs-switch"
          aria-checked={keepAudio}
          aria-label={strings.voice.keepAudio.label}
          aria-describedby={hintId}
          onClick={() => {
            const next = !keepAudio;
            setKeepAudio(next);
            writeKeepAudioPreference(next);
          }}
        >
          <span className="vs-switch__knob" aria-hidden="true" />
        </button>
        <span className="vs-keep__label">{strings.voice.keepAudio.label}</span>
        <span id={hintId} className="vs-safe-pill">
          {keepAudio ? strings.voice.keepAudio.on : strings.voice.keepAudio.off}
        </span>
      </div>

      {error ? (
        <p className="vs-note" role="alert">
          {strings.voice.review.saveErrorGeneric}
        </p>
      ) : null}

      {confirmingReRecord ? (
        <div
          className="vs-row vs-row--confirm"
          role="group"
          aria-label={strings.voice.review.reRecord}
        >
          <p className="vs-note">{strings.voice.review.discardConfirm}</p>
          <Button variant="danger" onClick={onReRecord}>
            {strings.voice.review.confirmDiscard}
          </Button>
          <Button variant="secondary" onClick={() => setConfirmingReRecord(false)}>
            {strings.voice.review.reRecord}
          </Button>
        </div>
      ) : (
        <div className="vs-row">
          <Button variant="secondary" onClick={() => setConfirmingReRecord(true)} disabled={saving}>
            {strings.voice.review.reRecord}
          </Button>
          <Button
            variant="primary"
            className="vs-flex-2"
            disabled={!canSave}
            onClick={() => void save()}
          >
            {saving ? strings.voice.review.saving : strings.voice.review.save}
          </Button>
        </div>
      )}
      <button type="button" className="vs-text-btn vs-text-btn--muted" onClick={onClose}>
        {strings.voice.recording.close}
      </button>
    </div>
  );
}
