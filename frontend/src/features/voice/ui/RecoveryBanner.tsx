import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { formatDuration, interpolate } from '@/lib/format';
import { formatDayMonth } from '@/lib/datetime';
import type { RecordingRecord } from '@/features/voice/lib';

import { ApiError } from '@/lib/api';

export interface RecoveryBannerProps {
  interrupted: RecordingRecord[];
  ready: RecordingRecord[];
  recovering: boolean;
  onRecover: (id: number) => Promise<unknown>;
  onDiscard: (id: number) => Promise<void>;
}

type BannerError = 'network' | 'generic' | null;

/** Calm card above the note list: interrupted or queued recordings, one row each (D-04, D-10). */
export function RecoveryBanner({
  interrupted,
  ready,
  recovering,
  onRecover,
  onDiscard,
}: RecoveryBannerProps) {
  const [confirming, setConfirming] = useState<number | null>(null);
  const [error, setError] = useState<BannerError>(null);
  const rows = [...interrupted, ...ready];
  if (rows.length === 0) return null;

  const title =
    rows.length === 1
      ? interrupted.length === 1
        ? strings.voice.recovery.titleOne
        : strings.voice.recovery.queuedOne
      : interrupted.length > 0
        ? interpolate(strings.voice.recovery.titleMany, { n: rows.length })
        : interpolate(strings.voice.recovery.queuedMany, { n: rows.length });

  const recover = async (id: number) => {
    setError(null);
    try {
      await onRecover(id);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 0 ? 'network' : 'generic');
    }
  };

  return (
    <section className="vs-recovery" role="status" aria-live="polite">
      <h2 className="vs-recovery__title">{title}</h2>
      {recovering ? <p className="vs-recovery__body">{strings.voice.recovery.progress}</p> : null}
      {rows.map((row) => (
        <div className="vs-recovery__row" key={row.id}>
          <p className="vs-recovery__body">
            {interpolate(strings.voice.recovery.body, {
              duration: formatDuration(row.durationMs),
              date: formatDayMonth(new Date(row.occurredAt)),
            })}
          </p>
          {confirming === row.id ? (
            <div
              className="vs-row vs-row--confirm"
              role="group"
              aria-label={strings.voice.recovery.discard}
            >
              <p className="vs-note">{strings.voice.recovery.discardConfirm}</p>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirming(null);
                  void onDiscard(row.id as number);
                }}
              >
                {strings.voice.recovery.confirmDiscard}
              </Button>
              <Button variant="secondary" onClick={() => setConfirming(null)}>
                {strings.voice.recording.keepRecording}
              </Button>
            </div>
          ) : (
            <div className="vs-row">
              <Button
                variant="primary"
                className="vs-flex-2"
                disabled={recovering}
                onClick={() => void recover(row.id as number)}
              >
                {strings.voice.recovery.recover}
              </Button>
              <Button
                variant="secondary"
                disabled={recovering}
                onClick={() => setConfirming(row.id as number)}
              >
                {strings.voice.recovery.discard}
              </Button>
            </div>
          )}
        </div>
      ))}
      {error ? (
        <p className="vs-note" role="alert">
          {error === 'network' ? strings.voice.recovery.network : strings.voice.transcribing.error}{' '}
          <button
            type="button"
            className="vs-text-btn"
            onClick={() => void recover(rows[0]?.id as number)}
          >
            {strings.voice.transcribing.retry}
          </button>
        </p>
      ) : null}
    </section>
  );
}
