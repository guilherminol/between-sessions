import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';

import { eraseAudio, fetchAudio } from './api';
import { AudioPlayer } from './AudioPlayer';
import { BLOB_URL, stubObjectUrl, unstubObjectUrl } from './test-helpers';

vi.mock('./api', async () => {
  const { mockNotesApi } = await import('./test-helpers');
  return mockNotesApi();
});

const BYTES = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' });

function createCalls(): Array<[Blob | MediaSource]> {
  return vi.mocked(URL.createObjectURL).mock.calls as Array<[Blob | MediaSource]>;
}

function renderPlayer(props: Partial<React.ComponentProps<typeof AudioPlayer>> = {}) {
  const onErased = vi.fn();
  const utils = render(<AudioPlayer noteId={7} onErased={onErased} {...props} />);
  return { ...utils, onErased };
}

async function openEraseConfirm(): Promise<HTMLElement> {
  await screen.findByLabelText(strings.notes.playLabel);
  await userEvent.click(screen.getByRole('button', { name: strings.notes.eraseAudio }));
  return screen.findByRole('alertdialog');
}

describe('AudioPlayer', () => {
  beforeEach(() => {
    stubObjectUrl();
    vi.mocked(fetchAudio).mockResolvedValue(BYTES);
    vi.mocked(eraseAudio).mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.clearAllMocks();
    unstubObjectUrl();
  });

  it('fetches the bytes on mount and plays them through a Blob URL with the stored mime', async () => {
    renderPlayer();
    const audio = await screen.findByLabelText(strings.notes.playLabel);
    expect(audio.tagName).toBe('AUDIO');
    expect(audio).toHaveAttribute('controls');
    expect(audio.getAttribute('src')).toBe(BLOB_URL);
    expect(fetchAudio).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchAudio).mock.calls[0]?.[0]).toBe(7);
    expect(createCalls()[0]?.[0]).toBeInstanceOf(Blob);
    expect((createCalls()[0]?.[0] as Blob).type).toBe('audio/webm');
  });

  it('uses the mime prop when the response carries no type', async () => {
    vi.mocked(fetchAudio).mockResolvedValueOnce(new Blob([new Uint8Array([1])]));
    renderPlayer({ mime: 'audio/mp4' });
    await screen.findByLabelText(strings.notes.playLabel);
    expect((createCalls()[0]?.[0] as Blob).type).toBe('audio/mp4');
  });

  it('revokes the Blob URL on unmount', async () => {
    const { unmount } = renderPlayer();
    await screen.findByLabelText(strings.notes.playLabel);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
  });

  it('revokes the previous URL and loads again when the note changes', async () => {
    const { rerender } = renderPlayer();
    await screen.findByLabelText(strings.notes.playLabel);
    vi.mocked(fetchAudio).mockResolvedValueOnce(
      new Blob([new Uint8Array([9])], { type: 'audio/mpeg' }),
    );
    rerender(<AudioPlayer noteId={8} onErased={vi.fn()} />);
    await waitFor(() => expect(fetchAudio).toHaveBeenCalledTimes(2));
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
    expect(screen.getByLabelText(strings.notes.playLabel)).toBeInTheDocument();
    expect(createCalls()).toHaveLength(2);
  });

  it('drops a load that resolves after unmount (no leaked URL)', async () => {
    let release: (bytes: Blob) => void = () => undefined;
    vi.mocked(fetchAudio).mockImplementationOnce(
      () =>
        new Promise<Blob>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    const { unmount } = renderPlayer();
    expect(screen.getByRole('status')).toHaveTextContent(strings.common.loading);
    unmount();
    await act(async () => {
      release(BYTES);
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  it('shows audioError and no player when the fetch fails', async () => {
    vi.mocked(fetchAudio).mockRejectedValueOnce(new ApiError(404, 'gone'));
    renderPlayer();
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.audioError);
    expect(screen.queryByLabelText(strings.notes.playLabel)).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('shows audioError instead of a silent broken player when the media element itself fails', async () => {
    // Real-phone finding (Phase 3): the bytes arrived, but the browser refused `<audio src="blob:…">`
    // (CSP without media-src). The element fires `error`; the sheet must say so.
    renderPlayer();
    const audio = await screen.findByLabelText(strings.notes.playLabel);
    fireEvent.error(audio);
    expect(screen.getByRole('alert')).toHaveTextContent(strings.notes.audioError);
    expect(screen.queryByLabelText(strings.notes.playLabel)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('resets to loading on a note change: never the previous URL, never a stale error', async () => {
    const { rerender } = renderPlayer();
    await screen.findByLabelText(strings.notes.playLabel);
    // (a) loaded player → the next note shows loading while its bytes come, not the old (revoked) URL
    let release!: (bytes: Blob) => void;
    vi.mocked(fetchAudio).mockImplementationOnce(
      () =>
        new Promise<Blob>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    rerender(<AudioPlayer noteId={8} onErased={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent(strings.common.loading);
    expect(screen.queryByLabelText(strings.notes.playLabel)).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
    await act(async () => {
      release(new Blob([new Uint8Array([9])], { type: 'audio/mpeg' }));
    });
    expect(await screen.findByLabelText(strings.notes.playLabel)).toBeInTheDocument();
    expect((createCalls()[1]?.[0] as Blob).type).toBe('audio/mpeg');
    // (b) failed load → the next note starts clean instead of staying on the error
    vi.mocked(fetchAudio).mockRejectedValueOnce(new ApiError(503, 'boom'));
    rerender(<AudioPlayer noteId={9} onErased={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.audioError);
    rerender(<AudioPlayer noteId={10} onErased={vi.fn()} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(strings.common.loading);
    expect(await screen.findByLabelText(strings.notes.playLabel)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Apagar só o áudio asks first; Escape and Cancelar keep the audio', async () => {
    renderPlayer();
    const dialog = await openEraseConfirm();
    expect(dialog).toHaveAccessibleName(strings.notes.eraseAudio);
    expect(dialog).toHaveTextContent(strings.notes.eraseAudioBody);
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(eraseAudio).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: strings.notes.eraseAudio }));
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: strings.notes.cancel }),
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(eraseAudio).not.toHaveBeenCalled();
    expect(screen.getByLabelText(strings.notes.playLabel)).toBeInTheDocument();
  });

  it('confirming erases only the audio and calls onErased', async () => {
    const { onErased } = renderPlayer();
    await openEraseConfirm();
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: strings.notes.eraseAudioConfirm,
      }),
    );
    expect(eraseAudio).toHaveBeenCalledWith(7);
    expect(onErased).toHaveBeenCalledTimes(1);
  });

  it('a failed erase keeps the player and shows eraseAudioError', async () => {
    vi.mocked(eraseAudio).mockRejectedValueOnce(new ApiError(500, 'boom'));
    const { onErased } = renderPlayer();
    await openEraseConfirm();
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: strings.notes.eraseAudioConfirm,
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.eraseAudioError);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByLabelText(strings.notes.playLabel)).toBeInTheDocument();
    expect(onErased).not.toHaveBeenCalled();
  });
});
