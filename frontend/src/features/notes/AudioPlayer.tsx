import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { strings } from '@/i18n';
import { formatPlayback, interpolate } from '@/lib/format';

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
  return <EditorialPlayer src={src} onError={() => setFailed(true)} />;
}

/** Playback rates of the discreet speed control, in the order the button cycles them. */
const RATES = [1, 1.25, 1.5] as const;
/**
 * Chrome reports `duration === Infinity` for a MediaRecorder webm blob until the file is seeked
 * to its end; a value far past any real length makes the browser compute it and answer back
 * through `durationchange`.
 */
const SEEK_TO_END = 1e101;

/** `1×`, `1,25×`, `1,5×` (PT-BR decimal comma). */
function formatRate(rate: number): string {
  return rate === 1 ? '1×' : `${String(rate).replace('.', ',')}×`;
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path
        d="M8 5.3v13.4a.6.6 0 0 0 .92.51l10.26-6.7a.6.6 0 0 0 0-1.02L8.92 4.79a.6.6 0 0 0-.92.51z"
        fill="currentColor"
      />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="6.6" y="5" width="3.7" height="14" rx="1.1" fill="currentColor" />
      <rect x="13.7" y="5" width="3.7" height="14" rx="1.1" fill="currentColor" />
    </svg>
  );
}

/**
 * The editorial player (owner, after the Phase 3 real-phone check): the native `controls` painted
 * a white bar in Cacau and exposed the browser's download menu, so the real `<audio>` stays in
 * the DOM headless and every control is ours, in tokens: a round Play/Pause, a seek slider, the
 * time in tabular numerals and a discreet speed button. Nothing here touches the network.
 */
function EditorialPlayer({ src, onError }: { src: string; onError: () => void }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(Number.NaN);
  const [rateIndex, setRateIndex] = useState(0);
  /** True while the element sits at the end only so Chrome learns the real length. */
  const seekingToEnd = useRef(false);

  const known = Number.isFinite(duration);
  const rate = RATES[rateIndex] ?? 1;
  const elapsed = formatPlayback(time);
  const total = known ? formatPlayback(duration) : strings.notes.audioDurationUnknown;
  const progress = known && duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

  /** Reads the length the element reports; an unknown one is resolved by the end-seek. */
  const syncDuration = () => {
    const el = audioRef.current;
    if (el === null) return;
    setDuration(el.duration);
    if (el.duration === Infinity && !playing && el.paused && !seekingToEnd.current) {
      seekingToEnd.current = true;
      el.currentTime = SEEK_TO_END; // `durationchange` follows with the real value
    }
  };

  const onDurationChange = () => {
    syncDuration();
    const el = audioRef.current;
    if (seekingToEnd.current && el !== null && Number.isFinite(el.duration)) {
      seekingToEnd.current = false;
      el.currentTime = 0; // back to the start, as nothing had been listened
      setTime(0);
    }
  };

  const onTimeUpdate = () => {
    const el = audioRef.current;
    if (el !== null && !seekingToEnd.current) setTime(el.currentTime);
  };

  const toggle = () => {
    const el = audioRef.current;
    if (el === null) return;
    if (playing) {
      el.pause();
    } else {
      void el.play().catch(() => setPlaying(false)); // refused by the browser: stays on Ouvir
    }
  };

  const seek = (next: number) => {
    const el = audioRef.current;
    if (el !== null) el.currentTime = next;
    setTime(next);
  };

  const cycleRate = () => {
    const next = (rateIndex + 1) % RATES.length;
    setRateIndex(next);
    if (audioRef.current !== null) audioRef.current.playbackRate = RATES[next] ?? 1;
  };

  return (
    <div className="player">
      <audio
        ref={audioRef}
        className="player__audio"
        src={src}
        preload="metadata"
        onError={onError}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={syncDuration}
        onDurationChange={onDurationChange}
        onTimeUpdate={onTimeUpdate}
      />
      <button
        type="button"
        className="player__toggle"
        data-playing={playing ? 'true' : 'false'}
        onClick={toggle}
        aria-label={playing ? strings.notes.pauseLabel : strings.notes.playLabel}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div className="player__body">
        <input
          type="range"
          className="player__seek"
          style={{ '--player-progress': `${progress}%` } as CSSProperties}
          min={0}
          max={known ? duration : 0}
          step={0.1}
          value={known ? Math.min(time, duration) : 0}
          disabled={!known}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label={strings.notes.seekLabel}
          aria-valuetext={
            known ? interpolate(strings.notes.seekValue, { elapsed, total }) : elapsed
          }
        />
        <p className="player__time" aria-hidden="true">
          <span className="player__elapsed">{elapsed}</span> /{' '}
          <span className="player__total">{total}</span>
        </p>
      </div>
      <button
        type="button"
        className="player__speed"
        onClick={cycleRate}
        aria-label={interpolate(strings.notes.speedLabel, { x: formatRate(rate) })}
      >
        {formatRate(rate)}
      </button>
    </div>
  );
}
