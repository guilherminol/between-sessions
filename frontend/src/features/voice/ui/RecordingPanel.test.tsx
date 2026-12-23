import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { type UseRecorderResult } from '@/features/voice/lib';
import { interpolate } from '@/lib/format';

import { RecordingPanel } from './RecordingPanel';
import { Wave } from './Wave';

function recorder(overrides: Partial<UseRecorderResult> = {}): UseRecorderResult {
  return {
    state: 'recording',
    elapsedMs: 0,
    levels: [0.1, 0.5, 1, 0.2, 0.3, 0.8, 0],
    chunkCount: 0,
    mimeType: 'audio/webm;codecs=opus',
    recordingId: 1,
    error: null,
    lastStopReason: null,
    lastFinished: null,
    autoPaused: false,
    start: vi.fn(async () => undefined),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(async () => null),
    cancel: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('RecordingPanel', () => {
  it('shows 00:00, 0 partes and a disabled finish button before the first chunk', () => {
    render(
      <RecordingPanel recorder={recorder()} onFinish={vi.fn()} onCancel={vi.fn()} headingId="h" />,
    );
    expect(screen.getByText('00:00')).toBeInTheDocument();
    expect(
      screen.getByText(interpolate(strings.voice.recording.safePillOther, { n: 0 })),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.voice.recording.finish })).toBeDisabled();
    expect(screen.getByRole('timer')).toHaveAttribute('aria-live', 'off');
    expect(screen.getByText(strings.voice.recording.prompt)).toBeInTheDocument();
  });

  it('enables Concluir e transcrever after the first chunk and counts parts', () => {
    render(
      <RecordingPanel
        recorder={recorder({ chunkCount: 3, elapsedMs: 65_000 })}
        onFinish={vi.fn()}
        onCancel={vi.fn()}
        headingId="h"
      />,
    );
    expect(screen.getByRole('button', { name: strings.voice.recording.finish })).toBeEnabled();
    // 1 to 4 chunks all announce the first part, in the singular
    expect(screen.getByText(strings.voice.recording.safePillOne)).toBeInTheDocument();
    expect(screen.getByText('01:05')).toBeInTheDocument();
  });

  it('reads 1 parte in the singular for one chunk, never "1 partes"', () => {
    render(
      <RecordingPanel
        recorder={recorder({ chunkCount: 1 })}
        onFinish={vi.fn()}
        onCancel={vi.fn()}
        headingId="h"
      />,
    );
    expect(screen.getByText(strings.voice.recording.safePillOne)).toBeInTheDocument();
    expect(
      screen.queryByText(interpolate(strings.voice.recording.safePillOther, { n: 1 })),
    ).toBeNull();
  });

  it('explains an automatic pause calmly and keeps Retomar and Concluir e transcrever', () => {
    render(
      <RecordingPanel
        recorder={recorder({ state: 'paused', autoPaused: true, chunkCount: 2 })}
        onFinish={vi.fn()}
        onCancel={vi.fn()}
        headingId="h"
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(strings.voice.recording.autoPaused);
    expect(screen.getByRole('button', { name: strings.voice.recording.resume })).toBeEnabled();
    expect(screen.getByRole('button', { name: strings.voice.recording.finish })).toBeEnabled();
  });

  it('announces every fifth part', () => {
    render(
      <RecordingPanel
        recorder={recorder({ chunkCount: 12 })}
        onFinish={vi.fn()}
        onCancel={vi.fn()}
        headingId="h"
      />,
    );
    expect(
      screen.getByText(interpolate(strings.voice.recording.safePillOther, { n: 10 })),
    ).toBeInTheDocument();
  });

  it('Pausar becomes Retomar and the wave freezes while paused', () => {
    const r = recorder({ state: 'paused', chunkCount: 2 });
    render(<RecordingPanel recorder={r} onFinish={vi.fn()} onCancel={vi.fn()} headingId="h" />);
    expect(
      screen.getByRole('button', { name: strings.voice.recording.resume }),
    ).toBeInTheDocument();
    expect(document.querySelector('.vs-waves--paused')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.voice.recording.finish })).toBeEnabled();
  });

  it('shows the limit copy when the engine stopped at 10 minutes', () => {
    render(
      <RecordingPanel
        recorder={recorder({ lastStopReason: 'limit', chunkCount: 200 })}
        onFinish={vi.fn()}
        onCancel={vi.fn()}
        headingId="h"
      />,
    );
    expect(screen.getByText(strings.voice.recording.limitReached)).toBeInTheDocument();
  });

  it('Descartar asks for confirmation before cancelling', async () => {
    const onCancel = vi.fn();
    render(
      <RecordingPanel recorder={recorder()} onFinish={vi.fn()} onCancel={onCancel} headingId="h" />,
    );
    const discard = screen.getByRole('button', { name: strings.voice.recording.discard });
    await userEventCompat(discard);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByText(strings.voice.recording.discardConfirm)).toBeInTheDocument();
    await userEventCompat(
      screen.getByRole('button', { name: strings.voice.recording.confirmDiscard }),
    );
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('Wave renders 7 bars from real levels and the calm animation when levels are null', () => {
    const { container, rerender } = render(<Wave levels={[0, 0.5, 1, 0.2, 0.3, 0.8, 0]} />);
    const bars = container.querySelectorAll('.vs-waves i');
    expect(bars).toHaveLength(7);
    expect(bars[2]).toHaveStyle({ height: '30.0px' });
    expect(bars[0]).toHaveStyle({ height: '8.0px' });
    rerender(<Wave levels={null} />);
    expect(container.querySelector('.vs-waves--calm')).toBeInTheDocument();
  });
});

async function userEventCompat(element: HTMLElement): Promise<void> {
  const { default: userEvent } = await import('@testing-library/user-event');
  await userEvent.click(element);
}
