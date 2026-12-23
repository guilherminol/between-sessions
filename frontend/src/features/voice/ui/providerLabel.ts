import { strings } from '@/i18n';

/** The label of the active provider as reported by the server (never guessed client-side). */
export function providerLabel(provider: string): string {
  const labels = strings.voice.provider;
  switch (provider) {
    case 'groq':
      return labels.groq;
    case 'openai':
      return labels.openai;
    case 'faster-whisper-local':
      return labels['faster-whisper-local'];
    case 'fake':
      return labels.fake;
    default:
      return provider;
  }
}
