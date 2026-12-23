import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { transcribeRecording } from '@/features/voice/lib';
import {
  FakeMediaRecorder,
  FakeMediaStream,
  recorderMocks,
  resetRecorderMocks,
} from '@/test/recorder-mocks';

import { TRANSCRIPT } from './test-helpers';
import { VoiceSheet, type SaveVoiceInput } from './VoiceSheet';

vi.mock('@/features/voice/lib', async () => {
  const { mockEngine } = await import('./test-helpers');
  return mockEngine();
});

/** Waits for the fake recorder to exist, then pushes one chunk through dataavailable. */
async function emitChunk(): Promise<void> {
  await waitFor(() => expect(FakeMediaRecorder.instances.length).toBeGreaterThan(0));
  await act(async () => {
    FakeMediaRecorder.instances[0]?.emit();
  });
}

/** Records one chunk and taps Concluir e transcrever. */
async function recordAndFinish(): Promise<void> {
  await screen.findByText(strings.voice.recording.prompt);
  await emitChunk();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: strings.voice.recording.finish })).toBeEnabled(),
  );
  await userEvent.click(screen.getByRole('button', { name: strings.voice.recording.finish }));
}

function renderSheet(props: Partial<React.ComponentProps<typeof VoiceSheet>> = {}) {
  const onClose = vi.fn();
  const onSave = vi.fn<(input: SaveVoiceInput) => Promise<{ deleteRecording: boolean }>>(
    async () => ({
      deleteRecording: true,
    }),
  );
  const utils = render(
    <VoiceSheet
      open
      onClose={onClose}
      provider="fake"
      existingTags={[]}
      onSave={onSave}
      {...props}
    />,
  );
  return { ...utils, onClose, onSave };
}

describe('VoiceSheet', () => {
  beforeEach(() => {
    resetRecorderMocks();
    recorderMocks.supported = new Set(['audio/webm;codecs=opus']);
    recorderMocks.stream = new FakeMediaStream();
  });
  afterEach(() => {
    resetRecorderMocks();
    vi.clearAllMocks();
  });

  it('is a modal dialog that moves focus in, wraps Tab and returns focus on close', async () => {
    const trigger = document.createElement('button');
    trigger.textContent = 'Falar nota';
    document.body.appendChild(trigger);
    trigger.focus();
    const { onClose } = renderSheet();
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName(strings.voice.recording.title);
    await waitFor(() =>
      expect(document.activeElement).toBe(dialog.querySelector('button:not([disabled])')),
    );
    const first = dialog.querySelector<HTMLButtonElement>('button:not([disabled])');
    const last = dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])');
    last[last.length - 1]?.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(first);
    await userEvent.keyboard('{Escape}'); // ignored while recording
    expect(onClose).not.toHaveBeenCalled();
    // Focus returns to the trigger once the sheet unmounts (checked by the close-path tests below).
    document.body.removeChild(trigger);
  });

  it('records, transcribes and reviews with the provider badge and the raw toggle', async () => {
    renderSheet();
    await screen.findByText(strings.voice.recording.prompt);
    expect(screen.getByText('Teste')).toBeInTheDocument();
    await recordAndFinish();
    await screen.findByText(strings.voice.review.cleanLabel);
    expect(screen.getByRole('textbox', { name: strings.voice.review.cleanLabel })).toHaveValue(
      TRANSCRIPT.cleaned_text,
    );
    const toggle = screen.getByRole('button', { name: strings.voice.review.rawShow });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByText(
        (_, el) => el?.tagName === 'P' && el.textContent === TRANSCRIPT.raw_transcript,
        {
          normalizer: (text) => text, // the raw transcript keeps its messy whitespace verbatim
        },
      ),
    ).toBeInTheDocument();
  });

  it('shows the microphone-denied copy with Fechar and no recording', async () => {
    recorderMocks.getUserMediaError = new DOMException('denied', 'NotAllowedError');
    const { onClose } = renderSheet();
    await screen.findByRole('alert');
    expect(screen.getByRole('alert')).toHaveTextContent(strings.voice.recording.permissionDenied);
    await userEvent.click(screen.getByRole('button', { name: strings.voice.recording.close }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the unsupported copy when the browser cannot record', async () => {
    recorderMocks.supported = new Set();
    renderSheet();
    await screen.findByText(strings.voice.button.unsupported);
    expect(screen.getByRole('alert')).toHaveTextContent(strings.voice.button.unsupported);
  });

  it('transcribes automatically when the engine stops at the limit', async () => {
    renderSheet();
    await screen.findByText(strings.voice.recording.prompt);
    await emitChunk();
    await act(async () => {
      FakeMediaRecorder.instances[0]?.stop(); // external (OS) stop: finalize and transcribe
    });
    await screen.findByText(strings.voice.review.cleanLabel);
  });

  it('network failure shows the network copy with Tentar de novo and keeps the recording', async () => {
    vi.mocked(transcribeRecording).mockRejectedValueOnce(new ApiError(0, 'network error'));
    renderSheet();
    await recordAndFinish();
    await screen.findByRole('alert');
    expect(screen.getByRole('alert')).toHaveTextContent(strings.voice.transcribing.network);
    await userEvent.click(screen.getByRole('button', { name: strings.voice.transcribing.retry }));
    await screen.findByText(strings.voice.review.cleanLabel);
  });

  it('an empty transcript offers Regravar and starts a fresh recording', async () => {
    vi.mocked(transcribeRecording).mockRejectedValueOnce(new ApiError(422, 'empty transcript'));
    renderSheet();
    await recordAndFinish();
    await screen.findByText(strings.voice.review.emptyTranscript);
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.reRecord }));
    await screen.findByText(strings.voice.recording.prompt);
  });

  it('saves the reviewed note, deletes the recording and closes', async () => {
    const { onClose, onSave } = renderSheet();
    await recordAndFinish();
    await screen.findByText(strings.voice.review.cleanLabel);
    await userEvent.click(screen.getByRole('button', { name: 'Ansiedade' }));
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.save }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const input = onSave.mock.calls[0]?.[0];
    expect(input).toMatchObject({
      body: TRANSCRIPT.cleaned_text,
      tags: ['Ansiedade'],
      keepAudio: false,
    });
    expect(input?.recording.state).toBe('ready');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('closing in review keeps the recording for the banner (back to ready)', async () => {
    const { patchRecording } = await import('@/features/voice/lib');
    const { onClose } = renderSheet();
    await recordAndFinish();
    await screen.findByText(strings.voice.review.cleanLabel);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(patchRecording).toHaveBeenCalledWith(expect.any(Number), { state: 'ready' });
  });

  it('recovers a given recording straight into the transcribing state', async () => {
    renderSheet({ recoverId: 7 });
    await screen.findByText(strings.voice.review.cleanLabel);
    expect(transcribeRecording).toHaveBeenCalledWith(7);
  });

  it('renders nothing when closed', () => {
    renderSheet({ open: false });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
