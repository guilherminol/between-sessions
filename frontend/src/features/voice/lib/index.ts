/** Public barrel of the voice engine (plan 02-02) consumed by the UI plan 02-03. */
export { MAX_DURATION_MS, TIMESLICE_MS } from './recorder';
export type { StopReason } from './recorder';
export { pickMimeType, type PickedMime } from './mime';
export { WAVE_BARS } from './analyser';
export type { ChunkRecord } from '@/features/inbox/idb';
export { type RecordingRecord, type RecordingState } from './recordingStore';
export { transcriptionResponseSchema, type TranscriptionResponse } from './transcribe';
export {
  useRecorder,
  type RecorderErrorKind,
  type RecorderState,
  type UseRecorderResult,
} from './useRecorder';
export { useRecovery, type UseRecoveryResult } from './useRecovery';
export { recover, recoverPending, discardRecording, resultIds, takeResult } from './recovery';
export {
  deleteRecording,
  getBlob,
  getRecording,
  patchRecording,
  listReady,
  listInterrupted,
} from './recordingStore';
export { transcribeRecording } from './transcribe';
