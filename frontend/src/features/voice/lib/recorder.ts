import {
  type RecordingRecord,
  appendChunk,
  deleteRecording,
  getRecording,
  patchRecording,
  setActiveRecording,
} from './recordingStore';
import { attachAnalyser } from './analyser';

/** Recording constants (D-03): 3 s slices, 10-minute cap, 64 kbps mono keeps 10 min near 5 MB. */
export const TIMESLICE_MS = 3000;
export const MAX_DURATION_MS = 600_000;
export const AUDIO_BITS_PER_SECOND = 64_000;
const TICK_MS = 250;

export type StopReason = 'user' | 'limit' | 'external';

export interface RecorderControllerOptions {
  recordingId: number;
  mimeType: string;
  onChunk?: (count: number) => void;
  onTick?: (elapsedMs: number) => void;
  onLevels?: (levels: number[] | null) => void;
  onFinished?: (reason: StopReason) => void;
  /** Clock and limit injection points for tests (defaults: performance.now, MAX_DURATION_MS). */
  now?: () => number;
  maxDurationMs?: number;
}

/**
 * Owns the microphone for one recording (CAP-03): the original stream feeds only the
 * MediaRecorder, every chunk is persisted before the next write starts, the timer excludes
 * paused intervals, and the controller stops itself at MAX_DURATION_MS. `onstop` — after
 * `stop()`, after the limit, or after an OS kill — finalizes the row as `ready`.
 */
export class RecorderController {
  private seq = 0;
  private writes: Promise<void> = Promise.resolve();
  private startedAt = 0;
  private pausedAt: number | null = null;
  private pausedMs = 0;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private detachAnalyser: (() => void) | null = null;
  private finishPromise: Promise<void>;
  private resolveFinish: () => void = () => undefined;
  private finishReason: StopReason = 'external';
  private finalized = false;
  private readonly now: () => number;

  private constructor(
    private readonly stream: MediaStream,
    private readonly recorder: MediaRecorder,
    private readonly opts: RecorderControllerOptions,
  ) {
    this.now = opts.now ?? (() => performance.now());
    this.finishPromise = new Promise<void>((resolve) => {
      this.resolveFinish = resolve;
    });
  }

  static async start(opts: RecorderControllerOptions): Promise<RecorderController> {
    const stream: MediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    const recorder = new MediaRecorder(stream, {
      mimeType: opts.mimeType,
      audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
    });
    const controller = new RecorderController(stream, recorder, opts);
    controller.wire();
    setActiveRecording(opts.recordingId);
    controller.startedAt = controller.now();
    recorder.start(TIMESLICE_MS);
    controller.tickTimer = setInterval(() => {
      const elapsed = controller.elapsedMs();
      opts.onTick?.(elapsed);
      if (elapsed >= (opts.maxDurationMs ?? MAX_DURATION_MS) && recorder.state !== 'inactive') {
        void controller.stop('limit');
      }
    }, TICK_MS);
    // Only the clone reaches the Web Audio graph (D-09); the recording stream stays isolated.
    controller.detachAnalyser = attachAnalyser(stream.clone(), opts.onLevels ?? (() => undefined));
    return controller;
  }

  private wire(): void {
    this.recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size === 0) return;
      const seq = this.seq++;
      // Chain the writes so each chunk is on disk before the next one is processed.
      this.writes = this.writes
        .then(() => appendChunk(this.opts.recordingId, event.data, seq))
        .then(() => {
          this.opts.onChunk?.(seq + 1);
        })
        .catch(() => undefined);
    };
    this.recorder.onstop = () => {
      void this.finalize(this.finishReason);
    };
    this.recorder.onerror = () => {
      void patchRecording(this.opts.recordingId, { state: 'failed' });
    };
  }

  elapsedMs(): number {
    const now = this.pausedAt ?? this.now();
    return Math.max(0, now - this.startedAt - this.pausedMs);
  }

  get recordingId(): number {
    return this.opts.recordingId;
  }

  get state(): RecordingStateLike {
    return this.recorder.state;
  }

  pause(): void {
    if (this.recorder.state !== 'recording') return;
    this.pausedAt = this.now();
    this.recorder.pause();
  }

  resume(): void {
    if (this.recorder.state !== 'paused') return;
    if (this.pausedAt !== null) this.pausedMs += this.now() - this.pausedAt;
    this.pausedAt = null;
    this.recorder.resume();
  }

  /** Stops everything and resolves once the row is `ready`; returns the finished record. */
  async stop(reason: StopReason = 'user'): Promise<RecordingRecord> {
    this.finishReason = reason;
    this.teardown();
    if (this.recorder.state !== 'inactive') {
      this.recorder.stop();
    } else {
      void this.finalize(reason);
    }
    await this.finishPromise;
    const row = await getRecording(this.opts.recordingId);
    if (!row) throw new Error('recording vanished');
    return row;
  }

  /** Throws the recording away: tracks stopped, chunks and row deleted (D-02). */
  async cancel(): Promise<void> {
    setActiveRecording(null);
    this.teardown();
    this.recorder.onstop = null;
    this.recorder.ondataavailable = null;
    if (this.recorder.state !== 'inactive') this.recorder.stop();
    await this.writes;
    await deleteRecording(this.opts.recordingId);
    this.resolveFinish();
  }

  private teardown(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
    this.detachAnalyser?.();
    this.detachAnalyser = null;
    this.stream.getTracks().forEach((t) => t.stop());
  }

  private async finalize(reason: StopReason): Promise<void> {
    if (this.finalized) return;
    this.finalized = true;
    setActiveRecording(null);
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
    this.detachAnalyser?.();
    this.detachAnalyser = null;
    this.stream.getTracks().forEach((t) => t.stop());
    await this.writes;
    await patchRecording(this.opts.recordingId, { state: 'ready', durationMs: this.elapsedMs() });
    this.resolveFinish();
    this.opts.onFinished?.(reason);
  }
}

type RecordingStateLike = MediaRecorder['state'];
