import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDB } from 'idb';

import { DB_NAME, closeLocalDB } from '@/features/inbox/idb';
import {
  FakeMediaRecorder,
  FakeMediaStream,
  recorderMocks,
  resetRecorderMocks,
} from '@/test/recorder-mocks';

import {
  AUDIO_BITS_PER_SECOND,
  MAX_DURATION_MS,
  RecorderController,
  TIMESLICE_MS,
} from './recorder';
import {
  appendChunk,
  createRecording,
  getRecording,
  patchRecording,
  rawCounts,
  resetRecordingStoreForTests,
} from './recordingStore';

async function reset(): Promise<void> {
  resetRecordingStoreForTests();
  resetRecorderMocks();
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

async function until(cond: () => boolean | Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await cond())) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 5));
  }
}

function rec(index = 0): FakeMediaRecorder {
  const r = FakeMediaRecorder.instances[index];
  if (!r) throw new Error(`no fake recorder #${index}`);
  return r;
}

async function newRow(): Promise<number> {
  const row = await createRecording({
    clientId: crypto.randomUUID(),
    occurredAt: '2026-12-23T22:42:00-03:00',
    mimeType: 'audio/webm;codecs=opus',
    extension: 'webm',
  });
  return row.id as number;
}

describe('RecorderController', () => {
  beforeEach(async () => {
    await reset();
    recorderMocks.stream = new FakeMediaStream();
  });
  afterEach(reset);

  it('records 3 s slices at 64 kbps and persists every chunk in order', async () => {
    const id = await newRow();
    const controller = await RecorderController.start({
      recordingId: id,
      mimeType: 'audio/webm;codecs=opus',
    });
    const recorder = rec();
    expect(recorder.startCalls).toEqual([TIMESLICE_MS]);
    expect(recorder.stream).toBe(recorderMocks.stream);
    expect(recorder.mimeType).toBe('audio/webm;codecs=opus');
    expect(AUDIO_BITS_PER_SECOND).toBe(64_000);
    expect(TIMESLICE_MS).toBe(3000);

    recorder.chunkBytes = 100;
    recorder.emit();
    recorder.emit();
    recorder.emit();
    await until(async () => (await getRecording(id))?.chunkCount === 3);
    const row = await getRecording(id);
    expect(row?.sizeBytes).toBe(300);
    expect(row?.state).toBe('recording');
    expect(await rawCounts()).toEqual({ recordings: 1, chunks: 3 });
    await controller.cancel();
  });

  it('notifies onChunk with the running count after each persisted chunk', async () => {
    const counts: number[] = [];
    const controller = await RecorderController.start({
      recordingId: await newRow(),
      mimeType: 'audio/webm;codecs=opus',
      onChunk: (n) => counts.push(n),
    });
    const recorder = rec();
    recorder.emit();
    recorder.emit();
    recorder.emit();
    await until(() => counts.length === 3);
    expect(counts).toEqual([1, 2, 3]);
    await controller.cancel();
  });

  it('finalizes the row as ready with the elapsed duration on stop', async () => {
    const onFinished = vi.fn();
    const id = await newRow();
    const controller = await RecorderController.start({
      recordingId: id,
      mimeType: 'audio/webm;codecs=opus',
      onFinished,
    });
    rec(0).emit();
    await until(async () => (await getRecording(id))?.chunkCount === 1);
    const finished = await controller.stop('user');
    expect(finished.state).toBe('ready');
    expect(finished.durationMs).toBeGreaterThanOrEqual(0);
    expect(onFinished).toHaveBeenCalledWith('user');
    expect(rec(0).stopCalls).toBe(1);
    expect(recorderMocks.stream?.tracks[0]?.stop).toHaveBeenCalled();
    expect(recorderMocks.stream?.clones[0]?.tracks[0]?.stop).toHaveBeenCalled();
  });

  it('excludes paused intervals from the elapsed time (injected clock)', async () => {
    let clock = 100_000;
    const controller = await RecorderController.start({
      recordingId: await newRow(),
      mimeType: 'audio/webm;codecs=opus',
      now: () => clock,
    });
    clock += 10_000;
    expect(controller.elapsedMs()).toBe(10_000);
    controller.pause();
    expect(rec(0).state).toBe('paused');
    clock += 60_000;
    expect(controller.elapsedMs()).toBe(10_000); // frozen while paused
    controller.resume();
    expect(rec(0).resumeCalls).toBe(1);
    clock += 5_000;
    expect(controller.elapsedMs()).toBe(15_000);
    await controller.cancel();
  });

  it('flushes the data so far before an automatic pause and reports a dead track on resume', async () => {
    const controller = await RecorderController.start({
      recordingId: await newRow(),
      mimeType: 'audio/webm;codecs=opus',
    });
    const fake = rec(0);
    expect(fake.requestDataCalls).toBe(0);
    controller.pause({ flush: true }); // the visibilitychange path
    expect(fake.requestDataCalls).toBe(1);
    expect(fake.state).toBe('paused');
    controller.pause(); // plain pause does not ask for data
    expect(fake.requestDataCalls).toBe(1);
    controller.resume();
    expect(controller.resume()).toBe('no-track'); // not paused anymore: nothing to resume
    controller.pause();
    expect(controller.resume()).toBe('resumed');
    // The microphone track died while hidden (OS revoked it): no resume into silence.
    controller.pause();
    const track = recorderMocks.stream?.tracks[0];
    if (track) track.readyState = 'ended';
    expect(controller.resume()).toBe('no-track');
    expect(fake.resumeCalls).toBe(2);
    await controller.cancel();
  });

  it('stops by itself at the limit with reason limit (injected short limit)', async () => {
    const onFinished = vi.fn();
    const id = await newRow();
    let clock = 0;
    await RecorderController.start({
      recordingId: id,
      mimeType: 'audio/webm;codecs=opus',
      onFinished,
      now: () => clock,
      maxDurationMs: 500,
    });
    clock = 600; // the next 250 ms tick sees the limit crossed
    await until(() => onFinished.mock.calls.length > 0);
    expect(onFinished).toHaveBeenCalledWith('limit');
    expect((await getRecording(id))?.state).toBe('ready');
    expect(rec(0).stopCalls).toBe(1);
    expect(MAX_DURATION_MS).toBe(600_000);
  });

  it('treats an external stop (OS kill) as a finished recording', async () => {
    const onFinished = vi.fn();
    const id = await newRow();
    await RecorderController.start({
      recordingId: id,
      mimeType: 'audio/webm;codecs=opus',
      onFinished,
    });
    rec(0).emit();
    await until(async () => (await getRecording(id))?.chunkCount === 1);
    rec(0).stop(); // browser-initiated: the OS killed the stream
    await until(() => onFinished.mock.calls.length > 0);
    expect(onFinished).toHaveBeenCalledWith('external');
    expect((await getRecording(id))?.state).toBe('ready');
  });

  it('the recording in progress is never listed as interrupted; a finished or cancelled one is gone', async () => {
    const { listInterrupted } = await import('./recordingStore');
    const id = await newRow();
    const controller = await RecorderController.start({
      recordingId: id,
      mimeType: 'audio/webm;codecs=opus',
    });
    rec().emit();
    await until(async () => (await getRecording(id))?.chunkCount === 1);
    expect(await listInterrupted()).toEqual([]); // live: not interrupted
    await controller.cancel();
    expect(await listInterrupted()).toEqual([]);
    // A row left in `recording` with chunks after the controller is gone (OS kill) IS interrupted.
    const orphan = await createRecording({
      clientId: 'orphan',
      occurredAt: 'now',
      mimeType: 'audio/webm',
      extension: 'webm',
    });
    await appendChunk(orphan.id as number, new Blob(['x']), 0);
    expect((await listInterrupted()).map((r) => r.id)).toEqual([orphan.id]);
  });

  it('cancel deletes the row and its chunks and stops every track', async () => {
    const id = await newRow();
    const controller = await RecorderController.start({
      recordingId: id,
      mimeType: 'audio/webm;codecs=opus',
    });
    rec(0).emit();
    await until(async () => (await getRecording(id))?.chunkCount === 1);
    await controller.cancel();
    expect(await getRecording(id)).toBeUndefined();
    expect(await rawCounts()).toEqual({ recordings: 0, chunks: 0 });
    expect(recorderMocks.stream?.tracks[0]?.stop).toHaveBeenCalled();
    expect(recorderMocks.stream?.clones[0]?.tracks[0]?.stop).toHaveBeenCalled();
  });

  it('a failed row stays failed and ignores further transitions', async () => {
    const id = await newRow();
    const controller = await RecorderController.start({
      recordingId: id,
      mimeType: 'audio/webm;codecs=opus',
    });
    await patchRecording(id, { state: 'failed' });
    controller.pause();
    controller.resume();
    expect((await getRecording(id))?.state).toBe('failed');
    await controller.cancel();
    expect(await getRecording(id)).toBeUndefined();
  });
});
