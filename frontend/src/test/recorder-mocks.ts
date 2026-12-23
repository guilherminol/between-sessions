/**
 * Resettable browser mocks for the voice engine (plan 02-02): `navigator.mediaDevices.getUserMedia`,
 * `MediaRecorder` and `AudioContext`. Installed globally by `src/test/setup.ts`; every test starts
 * from an inert state (nothing supported, no microphone) and opts in through `recorderMocks`.
 */
import { vi } from 'vitest';

export class FakeMediaStreamTrack {
  readonly stop = vi.fn();
  readyState: 'live' | 'ended' = 'live';
}

export class FakeMediaStream {
  readonly tracks: FakeMediaStreamTrack[] = [new FakeMediaStreamTrack()];
  clones: FakeMediaStream[] = [];

  getTracks(): FakeMediaStreamTrack[] {
    return this.tracks;
  }

  clone(): FakeMediaStream {
    const clone = new FakeMediaStream();
    this.clones.push(clone);
    return clone;
  }
}

type Listener<T extends Event = Event> = ((event: T) => void) | null;

export class FakeMediaRecorder {
  static readonly instances: FakeMediaRecorder[] = [];
  static isTypeSupported = vi.fn((type: string) => recorderMocks.supported.has(type));

  mimeType: string;
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  ondataavailable: Listener | null = null;
  onstop: Listener | null = null;
  onerror: Listener | null = null;
  startCalls: number[] = [];
  pauseCalls = 0;
  resumeCalls = 0;
  stopCalls = 0;
  requestDataCalls = 0;
  chunkBytes = 1024;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    public readonly stream: FakeMediaStream,
    options?: MediaRecorderOptions,
  ) {
    this.mimeType = options?.mimeType ?? '';
    FakeMediaRecorder.instances.push(this);
  }

  start(timeslice?: number): void {
    this.state = 'recording';
    this.startCalls.push(timeslice ?? 0);
    if (timeslice) {
      this.timer = setInterval(() => this.emit(), timeslice);
    }
  }

  /** Spec-defined in the recording state: hands over the data gathered so far. */
  requestData(): void {
    if (this.state === 'inactive') throw new DOMException('inactive', 'InvalidStateError');
    this.requestDataCalls += 1;
    this.emit();
  }

  pause(): void {
    this.pauseCalls += 1;
    this.state = 'paused';
    this.clear();
  }

  resume(): void {
    this.resumeCalls += 1;
    this.state = 'recording';
    const timeslice = this.startCalls[this.startCalls.length - 1];
    if (timeslice) this.timer = setInterval(() => this.emit(), timeslice);
  }

  stop(): void {
    this.stopCalls += 1;
    this.clear();
    this.emit();
    this.state = 'inactive';
    this.onstop?.(new Event('stop'));
  }

  /** Test hook: one dataavailable event right now. */
  emit(): void {
    this.ondataavailable?.({ data: new Blob([new Uint8Array(this.chunkBytes)]) } as BlobEvent);
  }

  private clear(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

export class FakeAnalyserNode {
  fftSize = 128;
  amplitude = 64;
  getByteTimeDomainData(array: Uint8Array): void {
    for (let i = 0; i < array.length; i++) {
      array[i] = 128 + Math.round(Math.sin(i / 3) * this.amplitude);
    }
  }
}

export class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  readonly destination = {};
  readonly analyser = new FakeAnalyserNode();
  readonly close = vi.fn(() => {
    this.state = 'closed';
    return Promise.resolve();
  });
  resumeImpl: (() => Promise<void>) | null = null;
  readonly sources: FakeMediaStream[] = [];

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createMediaStreamSource(stream: FakeMediaStream): { connect: (node: unknown) => void } {
    this.sources.push(stream);
    return { connect: vi.fn() };
  }

  createAnalyser(): FakeAnalyserNode {
    return this.analyser;
  }

  resume(): Promise<void> {
    if (this.resumeImpl) return this.resumeImpl();
    this.state = 'running';
    return Promise.resolve();
  }
}

export interface RecorderMocks {
  /** MIME types `MediaRecorder.isTypeSupported` accepts (empty by default). */
  supported: Set<string>;
  /** What getUserMedia resolves to; null by default (rejects with NotSupportedError). */
  stream: FakeMediaStream | null;
  /** Set to make getUsermedia reject with this error. */
  getUserMediaError: Error | null;
  /** Set to make `new AudioContext()` throw. */
  audioContextError: Error | null;
}

export const recorderMocks: RecorderMocks = {
  supported: new Set(),
  stream: null,
  getUserMediaError: null,
  audioContextError: null,
};

export function resetRecorderMocks(): void {
  recorderMocks.supported = new Set();
  recorderMocks.stream = null;
  recorderMocks.getUserMediaError = null;
  recorderMocks.audioContextError = null;
  FakeMediaRecorder.instances.length = 0;
  FakeAudioContext.instances.length = 0;
  FakeMediaRecorder.isTypeSupported.mockClear();
}

export const getUserMediaMock = vi.fn(async (): Promise<FakeMediaStream> => {
  if (recorderMocks.getUserMediaError) throw recorderMocks.getUserMediaError;
  if (!recorderMocks.stream) {
    throw new DOMException('no fake stream configured', 'NotSupportedError');
  }
  return recorderMocks.stream;
});

/** Installs the globals once (idempotent). */
export function installRecorderMocks(): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: getUserMediaMock },
  });
  Object.defineProperty(globalThis, 'MediaRecorder', {
    configurable: true,
    writable: true,
    value: FakeMediaRecorder,
  });
  Object.defineProperty(globalThis, 'AudioContext', {
    configurable: true,
    writable: true,
    value: function AudioContextMock() {
      if (recorderMocks.audioContextError) throw recorderMocks.audioContextError;
      return new FakeAudioContext();
    },
  });
  Object.defineProperty(globalThis, '__recorderMocks', {
    configurable: true,
    value: {
      recorderMocks,
      resetRecorderMocks,
      FakeMediaRecorder,
      FakeAudioContext,
      FakeMediaStream,
    },
  });
}
