import { useEffect, useState } from 'react';

import { strings } from '@/i18n';
import { pickMimeType } from '@/features/voice/lib';

export interface VoiceButtonProps {
  onStartRecording: () => void;
  /** True while the sheet is opening (permission prompt pending). */
  pending?: boolean;
}

/** `Falar nota`: live when the browser can record, calmly disabled when it cannot. */
export function VoiceButton({ onStartRecording, pending = false }: VoiceButtonProps) {
  const [supported, setSupported] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    // Capability probe on mount (and again when the page comes back, in case a permission changed).
    const probe = () => {
      if (active) setSupported(pickMimeType() !== null);
    };
    probe();
    window.addEventListener('focus', probe);
    return () => {
      active = false;
      window.removeEventListener('focus', probe);
    };
  }, []);

  const hintId = 'voice-hint';
  if (supported === false) {
    return (
      <button
        type="button"
        className="ed-mic"
        disabled
        aria-disabled="true"
        aria-describedby={hintId}
        title={strings.voice.button.unsupported}
      >
        <span className="voice-dot" aria-hidden="true" />
        <span className="ed-mic__label">{strings.voice.button.unsupported}</span>
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        className="ed-mic"
        aria-describedby={hintId}
        aria-busy={pending || supported === null}
        disabled={pending || supported === null}
        onClick={onStartRecording}
      >
        <span className="voice-dot" aria-hidden="true" />
        <span className="ed-mic__label">{strings.inbox.voice}</span>
      </button>
      <span id={hintId} className="sr-only">
        {strings.voice.button.hint}
      </span>
    </>
  );
}
