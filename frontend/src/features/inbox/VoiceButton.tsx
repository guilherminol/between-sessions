import { strings } from '@/i18n';

/** Positioned but disabled until Phase 2 enables voice capture. */
export function VoiceButton() {
  return (
    <button
      type="button"
      className="ed-mic"
      disabled
      aria-disabled="true"
      title={strings.inbox.voiceHint}
    >
      <span className="voice-dot" aria-hidden="true" />
      <span className="ed-mic__label">{strings.inbox.voice}</span>
    </button>
  );
}
