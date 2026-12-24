import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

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

/** The round Play/Pause button; `Ouvir áudio` until the element says it plays. */
function playButton(): HTMLElement {
  return screen.getByRole('button', { name: strings.notes.playLabel });
}

/** The real `<audio>`, headless in the DOM (no native controls). */
function audioEl(): HTMLAudioElement {
  const el = document.querySelector('audio');
  if (!(el instanceof HTMLAudioElement)) throw new Error('no <audio> in the document');
  return el;
}

/** jsdom never loads media: the length is written on the element the way the browser would. */
function mediaDuration(el: HTMLAudioElement, value: number): void {
  Object.defineProperty(el, 'duration', { value, configurable: true });
}

function mediaEvent(el: HTMLElement, type: string): void {
  fireEvent(el, new Event(type));
}

async function openEraseConfirm(): Promise<HTMLElement> {
  await screen.findByRole('button', { name: strings.notes.playLabel });
  await userEvent.click(screen.getByRole('button', { name: strings.notes.eraseAudio }));
  return screen.findByRole('alertdialog');
}

describe('AudioPlayer', () => {
  beforeEach(() => {
    stubObjectUrl();
    vi.mocked(fetchAudio).mockResolvedValue(BYTES);
    vi.mocked(eraseAudio).mockResolvedValue(undefined);
    // jsdom has no media stack: play/pause are no-ops here, the events are fired by the tests.
    vi.spyOn<HTMLMediaElement, 'play'>(HTMLMediaElement.prototype, 'play').mockResolvedValue(
      undefined,
    );
    vi.spyOn<HTMLMediaElement, 'pause'>(HTMLMediaElement.prototype, 'pause').mockImplementation(
      () => undefined,
    );
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    unstubObjectUrl();
  });

  it('fetches the bytes on mount and plays them through a Blob URL with the stored mime', async () => {
    renderPlayer();
    await screen.findByRole('button', { name: strings.notes.playLabel });
    const audio = audioEl();
    expect(audio.getAttribute('src')).toBe(BLOB_URL);
    expect(fetchAudio).toHaveBeenCalledTimes(1);
    expect(vi.mocked(fetchAudio).mock.calls[0]?.[0]).toBe(7);
    expect(createCalls()[0]?.[0]).toBeInstanceOf(Blob);
    expect((createCalls()[0]?.[0] as Blob).type).toBe('audio/webm');
  });

  it('uses the mime prop when the response carries no type', async () => {
    vi.mocked(fetchAudio).mockResolvedValueOnce(new Blob([new Uint8Array([1])]));
    renderPlayer({ mime: 'audio/mp4' });
    await screen.findByRole('button', { name: strings.notes.playLabel });
    expect((createCalls()[0]?.[0] as Blob).type).toBe('audio/mp4');
  });

  it('revokes the Blob URL on unmount', async () => {
    const { unmount } = renderPlayer();
    await screen.findByRole('button', { name: strings.notes.playLabel });
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
  });

  it('revokes the previous URL and loads again when the note changes', async () => {
    const { rerender } = renderPlayer();
    await screen.findByRole('button', { name: strings.notes.playLabel });
    vi.mocked(fetchAudio).mockResolvedValueOnce(
      new Blob([new Uint8Array([9])], { type: 'audio/mpeg' }),
    );
    rerender(<AudioPlayer noteId={8} onErased={vi.fn()} />);
    await waitFor(() => expect(fetchAudio).toHaveBeenCalledTimes(2));
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
    expect(screen.getByRole('button', { name: strings.notes.playLabel })).toBeInTheDocument();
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
    expect(screen.queryByRole('button', { name: strings.notes.playLabel })).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it('shows audioError instead of a silent broken player when the media element itself fails', async () => {
    // Real-phone finding (Phase 3): the bytes arrived, but the browser refused `<audio src="blob:…">`
    // (CSP without media-src). The element fires `error`; the sheet must say so.
    renderPlayer();
    await screen.findByRole('button', { name: strings.notes.playLabel });
    const audio = audioEl();
    mediaEvent(audio, 'error');
    expect(screen.getByRole('alert')).toHaveTextContent(strings.notes.audioError);
    expect(screen.queryByRole('button', { name: strings.notes.playLabel })).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('resets to loading on a note change: never the previous URL, never a stale error', async () => {
    const { rerender } = renderPlayer();
    await screen.findByRole('button', { name: strings.notes.playLabel });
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
    expect(screen.queryByRole('button', { name: strings.notes.playLabel })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_URL);
    await act(async () => {
      release(new Blob([new Uint8Array([9])], { type: 'audio/mpeg' }));
    });
    expect(
      await screen.findByRole('button', { name: strings.notes.playLabel }),
    ).toBeInTheDocument();
    expect((createCalls()[1]?.[0] as Blob).type).toBe('audio/mpeg');
    // (b) failed load → the next note starts clean instead of staying on the error
    vi.mocked(fetchAudio).mockRejectedValueOnce(new ApiError(503, 'boom'));
    rerender(<AudioPlayer noteId={9} onErased={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.audioError);
    rerender(<AudioPlayer noteId={10} onErased={vi.fn()} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(strings.common.loading);
    expect(
      await screen.findByRole('button', { name: strings.notes.playLabel }),
    ).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: strings.notes.playLabel })).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: strings.notes.playLabel })).toBeInTheDocument();
    expect(onErased).not.toHaveBeenCalled();
  });
});

describe('AudioPlayer · editorial player around a headless <audio>', () => {
  let play: MockInstance<() => Promise<void>>;

  beforeEach(() => {
    stubObjectUrl();
    vi.mocked(fetchAudio).mockResolvedValue(BYTES);
    play = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined) as MockInstance<() => Promise<void>>;
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    unstubObjectUrl();
  });

  async function ready(): Promise<HTMLAudioElement> {
    await screen.findByRole('button', { name: strings.notes.playLabel });
    return audioEl();
  }

  function seek(): HTMLElement {
    return screen.getByRole('slider', { name: strings.notes.seekLabel });
  }

  function speed(): HTMLElement {
    return screen.getByRole('button', { name: /^Velocidade / });
  }

  it('keeps the real element headless (no native controls, no download menu) behind editorial controls', async () => {
    renderPlayer();
    const audio = await ready();
    expect(audio).not.toHaveAttribute('controls');
    expect(audio).toHaveAttribute('preload', 'metadata');
    expect(audio.getAttribute('src')).toBe(BLOB_URL);
    expect(audio).toHaveClass('player__audio');
    expect(playButton()).toHaveClass('player__toggle');
    expect(playButton().querySelector('svg')).not.toBeNull(); // the glyph, hidden from AT
    expect(seek()).toHaveAttribute('type', 'range');
    expect(speed()).toHaveTextContent('1×');
    expect(speed()).toHaveAccessibleName('Velocidade 1×');
  });

  it('waits for the length: while it is unknown the slider is disabled and the total reads –:––', async () => {
    renderPlayer();
    const audio = await ready();
    expect(audio.duration).toBeNaN(); // jsdom, like Chrome before the metadata
    expect(seek()).toBeDisabled();
    expect(seek()).toHaveAttribute('aria-valuetext', '0:00');
    expect(screen.getByText(strings.notes.audioDurationUnknown)).toHaveClass('player__total');
    expect(screen.getByText('0:00')).toHaveClass('player__elapsed');
    expect(playButton()).toBeEnabled(); // listening never waits for the length
  });

  it('Ouvir áudio plays and turns into Pausar áudio; the element events drive the label', async () => {
    const user = userEvent.setup();
    renderPlayer();
    const audio = await ready();
    await user.click(playButton());
    expect(play).toHaveBeenCalledTimes(1);
    expect(playButton()).toHaveAccessibleName(strings.notes.playLabel); // until the element plays
    mediaEvent(audio, 'play');
    expect(screen.getByRole('button', { name: strings.notes.pauseLabel })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: strings.notes.playLabel })).toBeNull();
    await user.click(screen.getByRole('button', { name: strings.notes.pauseLabel }));
    expect(vi.mocked(HTMLMediaElement.prototype.pause)).toHaveBeenCalledTimes(1);
    mediaEvent(audio, 'pause');
    expect(playButton()).toBeInTheDocument();
    // the end of the file also brings Ouvir áudio back
    mediaEvent(audio, 'play');
    mediaEvent(audio, 'ended');
    expect(playButton()).toBeInTheDocument();
  });

  it('a refused play() (no gesture, blocked autoplay) leaves Ouvir áudio and no unhandled rejection', async () => {
    const user = userEvent.setup();
    play.mockRejectedValueOnce(new DOMException('Not allowed', 'NotAllowedError'));
    renderPlayer();
    await ready();
    await user.click(playButton());
    expect(play).toHaveBeenCalledTimes(1);
    expect(playButton()).toBeInTheDocument();
  });

  it('follows the loaded length and timeupdate: m:ss in tabular time, the slider value and its text', async () => {
    renderPlayer();
    const audio = await ready();
    mediaDuration(audio, 4.2);
    mediaEvent(audio, 'loadedmetadata');
    expect(screen.getByText('0:04')).toHaveClass('player__total');
    expect(seek()).toBeEnabled();
    expect(seek()).toHaveAttribute('max', '4.2');
    expect(seek()).toHaveAttribute('aria-valuetext', '0:00 de 0:04');
    audio.currentTime = 1.6;
    mediaEvent(audio, 'timeupdate');
    expect(screen.getByText('0:01')).toHaveClass('player__elapsed');
    expect(seek()).toHaveValue('1.6');
    expect(seek()).toHaveAttribute('aria-valuetext', '0:01 de 0:04');
    expect(seek()).toHaveStyle({ '--player-progress': '38.095238095238095%' });
    // Seeking from the slider moves the element and the clock
    fireEvent.change(seek(), { target: { value: '3.2' } });
    expect(audio.currentTime).toBe(3.2);
    expect(screen.getByText('0:03')).toHaveClass('player__elapsed');
    expect(seek()).toHaveAttribute('aria-valuetext', '0:03 de 0:04');
  });

  it('resolves an Infinite length (MediaRecorder webm) by seeking to the end and back to the start', async () => {
    renderPlayer();
    const audio = await ready();
    mediaDuration(audio, Infinity); // what Chrome reports for these blobs until they are seeked
    mediaEvent(audio, 'loadedmetadata');
    expect(audio.currentTime).toBe(1e101);
    expect(seek()).toBeDisabled();
    // Chrome now knows the real length: the player reads it and comes back to the start
    audio.currentTime = 3.4;
    mediaEvent(audio, 'timeupdate');
    expect(screen.getByText('0:00')).toHaveClass('player__elapsed'); // no flash of the end
    mediaDuration(audio, 3.4);
    mediaEvent(audio, 'durationchange');
    expect(audio.currentTime).toBe(0);
    expect(screen.getByText('0:03')).toHaveClass('player__total');
    expect(seek()).toBeEnabled();
    expect(seek()).toHaveAttribute('max', '3.4');
  });

  it('never runs the end-seek while playing (it would cut the listening)', async () => {
    renderPlayer();
    const audio = await ready();
    mediaEvent(audio, 'play');
    mediaDuration(audio, Infinity);
    mediaEvent(audio, 'durationchange');
    expect(audio.currentTime).toBe(0);
    expect(seek()).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.notes.pauseLabel })).toBeInTheDocument();
  });

  it('cycles the speed 1× → 1,25× → 1,5× → 1× on the element, the label and the text', async () => {
    const user = userEvent.setup();
    renderPlayer();
    const audio = await ready();
    expect(audio.playbackRate).toBe(1);
    await user.click(speed());
    expect(audio.playbackRate).toBe(1.25);
    expect(speed()).toHaveTextContent('1,25×');
    expect(speed()).toHaveAccessibleName('Velocidade 1,25×');
    await user.click(speed());
    expect(audio.playbackRate).toBe(1.5);
    expect(speed()).toHaveTextContent('1,5×');
    await user.click(speed());
    expect(audio.playbackRate).toBe(1);
    expect(speed()).toHaveTextContent('1×');
  });
});
