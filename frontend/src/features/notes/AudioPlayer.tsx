import { useEffect, useState } from 'react';

import { strings } from '@/i18n';

import { eraseAudio, fetchAudio } from './api';
import { ConfirmBlock } from './ConfirmBlock';

export interface AudioPlayerProps {
  noteId: number;
  /** Blob type when the response carries none (the server always sends the stored mime). */
  mime?: string;
  /** The erase answered 204: the parent drops `has_audio`; the note text stays. */
  onErased: () => void;
}

/**
 * Kept audio on the note sheet: the player (C12, D-05) plus *Apagar só o áudio*. The erase state
 * lives here; the player is remounted on every note change (see `KeptAudio`).
 */
export function AudioPlayer({ noteId, mime, onErased }: AudioPlayerProps) {
  const [confirming, setConfirming] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [eraseFailed, setEraseFailed] = useState(false);

  const erase = async () => {
    setErasing(true);
    setEraseFailed(false);
    try {
      await eraseAudio(noteId);
      setConfirming(false);
      onErased();
    } catch {
      setEraseFailed(true);
    } finally {
      setErasing(false);
    }
  };

  return (
    <div className="ns__block ns__block--audio">
      <span className="ns__label">{strings.notes.audioSection}</span>
      <KeptAudio key={noteId} noteId={noteId} mime={mime} />
      {confirming ? (
        <ConfirmBlock
          title={strings.notes.eraseAudio}
          body={strings.notes.eraseAudioBody}
          confirmLabel={strings.notes.eraseAudioConfirm}
          cancelLabel={strings.notes.cancel}
          onConfirm={() => void erase()}
          onCancel={() => {
            if (!erasing) setConfirming(false);
          }}
          busy={erasing}
          error={eraseFailed ? strings.notes.eraseAudioError : undefined}
        />
      ) : (
        <div className="player__row">
          <span className="ns__hint">{strings.notes.audioHint}</span>
          <button type="button" className="ns__text-btn" onClick={() => setConfirming(true)}>
            {strings.notes.eraseAudio}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * C12: kept audio through native controls fed by a Blob URL. The bytes are fetched with the
 * session cookie on mount only (D-05), live in memory for the player and are never cached by the
 * service worker or written to IndexedDB. The URL is revoked on unmount.
 *
 * Mounted with `key={noteId}`: another note gets a fresh element, so `src` and `failed` never
 * carry over (no stale URL, no error sticking to the next note). Any media failure on the element
 * itself (a CSP refusal, undecodable bytes) surfaces as `audioError`, never a silent broken player.
 */
function KeptAudio({ noteId, mime }: { noteId: number; mime?: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let url: string | null = null;
    fetchAudio(noteId, controller.signal).then(
      (bytes) => {
        if (!active) return; // unmounted or another note: the bytes are dropped, no URL is made
        const blob = bytes.type ? bytes : new Blob([bytes], { type: mime ?? 'audio/webm' });
        url = URL.createObjectURL(blob);
        setSrc(url);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
      controller.abort();
      if (url !== null) URL.revokeObjectURL(url); // Pitfall 5: Blob URLs leak otherwise
    };
  }, [noteId, mime]);

  if (failed) {
    return (
      <p className="ns__error" role="alert">
        {strings.notes.audioError}
      </p>
    );
  }
  if (src === null) {
    return (
      <p className="ns__hint" role="status">
        {strings.common.loading}
      </p>
    );
  }
  return (
    <div className="player">
      <audio
        className="player__audio"
        controls
        src={src}
        aria-label={strings.notes.playLabel}
        onError={() => setFailed(true)}
      />
    </div>
  );
}
