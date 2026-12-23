import { afterEach, describe, expect, it } from 'vitest';

import { recorderMocks, resetRecorderMocks } from '@/test/recorder-mocks';

import { MIME_CANDIDATES, pickMimeType } from './mime';

afterEach(() => resetRecorderMocks());

describe('pickMimeType', () => {
  it('tries the candidates in the approved order', () => {
    expect(MIME_CANDIDATES).toEqual(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']);
  });

  it('prefers opus webm, then plain webm, then mp4', () => {
    recorderMocks.supported = new Set(['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']);
    expect(pickMimeType()).toEqual({ mimeType: 'audio/webm;codecs=opus', extension: 'webm' });
    recorderMocks.supported = new Set(['audio/webm', 'audio/mp4']);
    expect(pickMimeType()).toEqual({ mimeType: 'audio/webm', extension: 'webm' });
    recorderMocks.supported = new Set(['audio/mp4']); // iOS Safari before 18.4
    expect(pickMimeType()).toEqual({ mimeType: 'audio/mp4', extension: 'mp4' });
  });

  it('returns null when nothing is supported', () => {
    recorderMocks.supported = new Set();
    expect(pickMimeType()).toBeNull();
  });

  it('returns null without MediaRecorder', () => {
    const original = globalThis.MediaRecorder;
    Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: undefined });
    try {
      expect(pickMimeType()).toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: original });
    }
  });
});
