/** Runtime container detection (CAP-04): never hard-code a platform's MIME type. */
export const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'] as const;

export interface PickedMime {
  mimeType: string;
  extension: 'webm' | 'mp4';
}

/** First supported candidate in the approved order, or null when the browser cannot record audio. */
export function pickMimeType(): PickedMime | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  for (const mimeType of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mimeType)) {
      return { mimeType, extension: mimeType.includes('mp4') ? 'mp4' : 'webm' };
    }
  }
  return null;
}
