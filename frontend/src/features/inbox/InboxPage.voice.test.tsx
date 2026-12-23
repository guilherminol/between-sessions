import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import type { Note } from '@/features/inbox/api';
import { deleteRecording, patchRecording, transcribeRecording } from '@/features/voice/lib';
import { appendChunk, createRecording } from '@/features/voice/lib/recordingStore';
import * as voiceApi from '@/features/voice/api';
import { TRANSCRIPT } from '@/features/voice/ui/test-helpers';
import {
  FakeMediaRecorder,
  FakeMediaStream,
  recorderMocks,
  resetRecorderMocks,
} from '@/test/recorder-mocks';

import { InboxPage } from './InboxPage';

const NOTE: Note = {
  id: 1,
  client_id: 'rec-1',
  title: 'Percebi que penso tanto antes de agir',
  body: TRANSCRIPT.cleaned_text,
  occurred_at: '2026-12-23T22:42:00-03:00',
  status: 'para_levar',
  source: 'voice',
  raw_transcript: TRANSCRIPT.raw_transcript,
  tags: [{ id: 1, name: 'ansiedade', kind: 'emotion' }],
  has_audio: false,
  created_at: '2026-12-23T22:42:05-03:00',
};

/** A tiny fake server: createNote stores the note (echoing the client id), listNotes returns it. */
const server: { notes: Note[]; online: boolean } = { notes: [], online: true };

vi.mock('@/features/inbox/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/inbox/api')>();
  return {
    ...actual,
    listNotes: vi.fn(async () => server.notes),
    createNote: vi.fn(async (p: { client_id: string }) => {
      if (!server.online) throw new Error('network error');
      const saved = { ...NOTE, client_id: p.client_id };
      server.notes = [saved];
      return saved;
    }),
  };
});

vi.mock('@/features/voice/lib', async () => {
  const { mockEngine } = await import('@/features/voice/ui/test-helpers');
  // Stores stay real (fake-indexeddb) but spied, so the assertions see the calls and the rows.
  const actual =
    await vi.importActual<typeof import('@/features/voice/lib')>('@/features/voice/lib');
  return mockEngine({
    transcribeRecording: vi.fn(async () => TRANSCRIPT),
    getBlob: vi.fn(async () => new Blob(['audio'])),
    patchRecording: vi.fn(actual.patchRecording),
    deleteRecording: vi.fn(actual.deleteRecording),
    getRecording: vi.fn(actual.getRecording),
  });
});

vi.mock('@/features/voice/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/voice/api')>();
  return {
    ...actual,
    getTranscriptionConfig: vi.fn(async () => ({
      provider: 'fake',
      model: 'fake-pt-BR',
      max_bytes: 20 * 1024 * 1024,
      max_seconds: 600,
      keep_audio_default: false as const,
    })),
    listTags: vi.fn(async () => [
      { id: 1, name: 'medo', kind: 'emotion' as const, usage_count: 2 },
    ]),
    attachAudio: vi.fn(async () => ({ has_audio: true as const })),
  };
});

function setOnline(value: boolean): void {
  server.online = value;
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

async function recordAndFinish(): Promise<void> {
  await screen.findByText(strings.voice.recording.prompt);
  await waitFor(() => expect(FakeMediaRecorder.instances.length).toBeGreaterThan(0));
  FakeMediaRecorder.instances[0]?.emit();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: strings.voice.recording.finish })).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole('button', { name: strings.voice.recording.finish }));
  await screen.findByText(strings.voice.review.cleanLabel);
}

describe('InboxPage voice flow', () => {
  beforeEach(() => {
    resetRecorderMocks();
    recorderMocks.supported = new Set(['audio/webm;codecs=opus']);
    recorderMocks.stream = new FakeMediaStream();
    server.notes = [];
    localStorage.clear(); // the keep-audio switch remembers its last position on the device
    setOnline(true);
    vi.mocked(voiceApi.attachAudio).mockClear();
  });
  afterEach(() => resetRecorderMocks());

  it('saves a dictated note online without audio and deletes the recording', async () => {
    render(<InboxPage />);
    await userEvent.click(screen.getByRole('button', { name: strings.inbox.voice }));
    await recordAndFinish();
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.save }));
    await waitFor(() => expect(deleteRecording).toHaveBeenCalledWith(expect.any(Number)));
    expect(voiceApi.attachAudio).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: NOTE.title })).toBeInTheDocument(),
    );
    expect(document.querySelector('.tag-voice')).toHaveTextContent('voz');
  });

  it('keeps the recording for the attach effect when keep-audio is on, then attaches and deletes', async () => {
    render(<InboxPage />);
    await userEvent.click(screen.getByRole('button', { name: strings.inbox.voice }));
    await recordAndFinish();
    await userEvent.click(screen.getByRole('switch', { name: strings.voice.keepAudio.label }));
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.save }));
    await waitFor(() =>
      expect(patchRecording).toHaveBeenCalledWith(expect.any(Number), {
        state: 'ready',
        keepAudio: true,
      }),
    );
    await waitFor(() =>
      // the blob, the container detected at runtime and the real elapsed duration of the fake recording
      expect(voiceApi.attachAudio).toHaveBeenCalledWith(
        1,
        expect.any(Blob),
        'audio/webm;codecs=opus',
        expect.any(Number),
      ),
    );
    await waitFor(() => expect(deleteRecording).toHaveBeenCalledWith(expect.any(Number)));
  });

  it('offline with keep-audio keeps the recording and attaches once the note syncs', async () => {
    setOnline(false);
    render(<InboxPage />);
    await userEvent.click(screen.getByRole('button', { name: strings.inbox.voice }));
    await recordAndFinish();
    await userEvent.click(screen.getByRole('switch', { name: strings.voice.keepAudio.label }));
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.save }));
    await waitFor(() =>
      expect(patchRecording).toHaveBeenCalledWith(expect.any(Number), {
        state: 'ready',
        keepAudio: true,
      }),
    );
    expect(deleteRecording).not.toHaveBeenCalled();
    expect(voiceApi.attachAudio).not.toHaveBeenCalled();
    // Back online: the outbox syncs, the note appears with its server id, the audio attaches.
    setOnline(true);
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(voiceApi.attachAudio).toHaveBeenCalledTimes(1), { timeout: 4000 });
    await waitFor(() => expect(deleteRecording).toHaveBeenCalledWith(expect.any(Number)));
  });

  it('offers an interrupted recording in the banner and recovers it into the review sheet', async () => {
    // A recording the OS killed: row still `recording` with a chunk on disk.
    const row = await createRecording({
      clientId: 'rec-int',
      occurredAt: '2026-12-22T10:00:00-03:00',
      mimeType: 'audio/webm;codecs=opus',
      extension: 'webm',
    });
    await appendChunk(row.id as number, new Blob(['x']), 0);
    render(<InboxPage />);
    expect(await screen.findByText(strings.voice.recovery.titleOne)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: strings.voice.recovery.recover }));
    await screen.findByText(strings.voice.review.cleanLabel);
    expect(transcribeRecording).toHaveBeenCalledWith(row.id);
    expect(screen.getByText('Teste')).toBeInTheDocument();
  });
});
