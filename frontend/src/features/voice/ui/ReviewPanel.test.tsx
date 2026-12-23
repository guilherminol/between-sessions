import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';

import { ReviewPanel, type ReviewInput } from './ReviewPanel';
import { TRANSCRIPT } from './test-helpers';

describe('ReviewPanel', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('edits the clean text and enables Salvar na pauta only when non-blank', async () => {
    render(
      <ReviewPanel
        transcript={TRANSCRIPT}
        existingTags={[]}
        onSave={vi.fn()}
        onReRecord={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const text = screen.getByRole('textbox', { name: strings.voice.review.cleanLabel });
    expect(text).toHaveValue(TRANSCRIPT.cleaned_text);
    const save = screen.getByRole('button', { name: strings.voice.review.save });
    expect(save).toBeEnabled();
    await userEvent.clear(text);
    expect(save).toBeDisabled();
  });

  it('toggles the verbatim transcript read-only behind Ver texto bruto', async () => {
    render(
      <ReviewPanel
        transcript={TRANSCRIPT}
        existingTags={[]}
        onSave={vi.fn()}
        onReRecord={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const toggle = screen.getByRole('button', { name: strings.voice.review.rawShow });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('raw-transcript')).toBeInTheDocument();
    expect(screen.getByText(strings.voice.review.rawHeading)).toBeInTheDocument();
  });

  it('keep-audio defaults to off with the discard hint and remembers the choice', async () => {
    const { unmount } = render(
      <ReviewPanel
        transcript={TRANSCRIPT}
        existingTags={[]}
        onSave={vi.fn()}
        onReRecord={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const toggle = screen.getByRole('switch', { name: strings.voice.keepAudio.label });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(strings.voice.keepAudio.off)).toBeInTheDocument();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(strings.voice.keepAudio.on)).toBeInTheDocument();
    unmount();
    render(
      <ReviewPanel
        transcript={TRANSCRIPT}
        existingTags={[]}
        onSave={vi.fn()}
        onReRecord={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('switch', { name: strings.voice.keepAudio.label })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('shows Salvando… disabled while in flight and passes body, tags and keepAudio', async () => {
    let release: () => void = () => undefined;
    const onSave = vi.fn<(input: ReviewInput) => Promise<void>>(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    render(
      <ReviewPanel
        transcript={TRANSCRIPT}
        existingTags={[]}
        onSave={onSave}
        onReRecord={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'trabalho' }));
    await userEvent.click(screen.getByRole('switch', { name: strings.voice.keepAudio.label }));
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.save }));
    expect(screen.getByRole('button', { name: strings.voice.review.saving })).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.voice.review.reRecord })).toBeDisabled();
    release();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      body: TRANSCRIPT.cleaned_text,
      tags: ['trabalho'],
      keepAudio: true,
    });
  });

  it('a server failure keeps the sheet open with the generic copy; Regravar asks first', async () => {
    const onSave = vi.fn(async () => {
      throw new ApiError(500, 'boom');
    });
    const onReRecord = vi.fn();
    render(
      <ReviewPanel
        transcript={TRANSCRIPT}
        existingTags={[]}
        onSave={onSave}
        onReRecord={onReRecord}
        onClose={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.save }));
    await vi.waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(strings.voice.review.saveErrorGeneric),
    );
    expect(screen.getByRole('button', { name: strings.voice.review.save })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: strings.voice.review.reRecord }));
    expect(onReRecord).not.toHaveBeenCalled();
    expect(screen.getByText(strings.voice.review.discardConfirm)).toBeInTheDocument();
  });
});

import { strings } from '@/i18n';
