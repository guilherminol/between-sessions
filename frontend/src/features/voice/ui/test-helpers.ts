import { vi } from 'vitest';

import type { RecordingRecord, TranscriptionResponse } from '@/features/voice/lib';

export const TRANSCRIPT: TranscriptionResponse = {
  raw_transcript: '  Percebi que penso tanto   antes de agir\n\n\nque travo.  ',
  cleaned_text: 'Percebi que penso tanto antes de agir\n\nque travo.',
  provider: 'fake',
  model: 'fake-pt-BR',
  duration_ms: 3000,
};

export function recording(overrides: Partial<RecordingRecord> = {}): RecordingRecord {
  return {
    id: 7,
    clientId: 'rec-1',
    createdAt: 1,
    occurredAt: '2026-12-23T22:42:00-03:00',
    mimeType: 'audio/webm;codecs=opus',
    extension: 'webm',
    state: 'ready',
    durationMs: 3000,
    sizeBytes: 2048,
    chunkCount: 2,
    lastChunkAt: 1,
    ...overrides,
  };
}

/**
 * Partial mock of the engine barrel: transport and stores mocked, hooks real. `recover` and
 * `takeResult` (which the sheet uses) are routed to the mocked `transcribeRecording`, because the
 * real recovery module imports `./transcribe` directly and would escape the barrel mock.
 */
export async function mockEngine(overrides: Record<string, unknown> = {}) {
  const actual =
    await vi.importActual<typeof import('@/features/voice/lib')>('@/features/voice/lib');
  const transcribe = vi.fn(async () => TRANSCRIPT);
  const mocks: Record<string, unknown> = {
    ...actual,
    transcribeRecording: transcribe,
    deleteRecording: vi.fn(async () => undefined),
    getRecording: vi.fn(async () => recording()),
    patchRecording: vi.fn(async () => undefined),
    recover: vi.fn(async (id: number) => (mocks.transcribeRecording as (i: number) => unknown)(id)),
    takeResult: vi.fn(() => undefined),
    ...overrides,
  };
  return mocks;
}
