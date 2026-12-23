const KEEP_AUDIO_KEY = 'between-sessions:keep-audio';

/** Device preference for "Guardar áudio" (default off — audio is discarded by default, D-02). */
export function readKeepAudioPreference(): boolean {
  try {
    return localStorage.getItem(KEEP_AUDIO_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeKeepAudioPreference(value: boolean): void {
  try {
    localStorage.setItem(KEEP_AUDIO_KEY, value ? '1' : '0');
  } catch {
    /* storage unavailable: the default (off) applies next time */
  }
}
