/**
 * Real audio wave from a CLONED stream (D-09): the original MediaStream is reserved for the
 * MediaRecorder; only the clone ever reaches the Web Audio graph, and nothing is connected to
 * `destination`. When AudioContext cannot be created or resumed the caller gets `null` once and
 * the UI shows the calm pulse (Spike § 2 item 4 — the silent-audio trap).
 */
export const WAVE_BARS = 7;

export function downsample(buffer: Uint8Array, bars: number = WAVE_BARS): number[] {
  const levels: number[] = [];
  const slice = Math.max(1, Math.floor(buffer.length / bars));
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * slice;
    for (let j = start; j < Math.min(start + slice, buffer.length); j++) {
      peak = Math.max(peak, Math.abs((buffer[j] ?? 128) - 128));
    }
    levels.push(Math.min(1, peak / 128));
  }
  return levels;
}

export function attachAnalyser(
  clone: MediaStream,
  onLevels: (levels: number[] | null) => void,
): () => void {
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch {
    onLevels(null);
    return () => clone.getTracks().forEach((t) => t.stop());
  }
  const source = ctx.createMediaStreamSource(clone);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  source.connect(analyser); // never ctx.destination: no playback, no feedback into the recording
  const buffer = new Uint8Array(analyser.fftSize);
  let frame = 0;
  const tick = () => {
    analyser.getByteTimeDomainData(buffer);
    onLevels(downsample(buffer));
    frame = requestAnimationFrame(tick);
  };
  void ctx.resume().then(
    () => {
      tick();
    },
    () => onLevels(null),
  );
  return () => {
    cancelAnimationFrame(frame);
    clone.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };
}
