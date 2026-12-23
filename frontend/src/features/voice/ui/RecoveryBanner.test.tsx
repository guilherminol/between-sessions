import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';

import { recording } from './test-helpers';
import { RecoveryBanner } from './RecoveryBanner';

const interrupted = (id: number, durationMs = 72_000) =>
  recording({
    id,
    clientId: `r-${id}`,
    state: 'recording',
    durationMs,
    occurredAt: '2026-12-22T10:00:00-03:00',
  });
const ready = (id: number) => recording({ id, clientId: `q-${id}`, state: 'ready' });

describe('RecoveryBanner', () => {
  it('renders nothing when no recording is waiting', () => {
    render(
      <RecoveryBanner
        interrupted={[]}
        ready={[]}
        recovering={false}
        onRecover={vi.fn()}
        onDiscard={vi.fn()}
      />,
    );
    expect(document.querySelector('.vs-recovery')).toBeNull();
  });

  it('names one interrupted recording with its duration and date', () => {
    render(
      <RecoveryBanner
        interrupted={[interrupted(1, 72_000)]}
        ready={[]}
        recovering={false}
        onRecover={vi.fn()}
        onDiscard={vi.fn()}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(strings.voice.recovery.titleOne);
    expect(
      screen.getByText(
        strings.voice.recovery.body.replace('{duration}', '1 min 12 s').replace('{date}', '22 dez'),
      ),
    ).toBeInTheDocument();
  });

  it('uses the plural title for several and a row per recording', () => {
    render(
      <RecoveryBanner
        interrupted={[interrupted(1), interrupted(2, 5_000)]}
        ready={[ready(3)]}
        recovering={false}
        onRecover={vi.fn()}
        onDiscard={vi.fn()}
      />,
    );
    expect(
      screen.getByText(strings.voice.recovery.titleMany.replace('{n}', '3')),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: strings.voice.recovery.recover })).toHaveLength(3);
  });

  it('shows the progress copy and disables both buttons while recovering', () => {
    render(
      <RecoveryBanner
        interrupted={[interrupted(1)]}
        ready={[]}
        recovering
        onRecover={vi.fn()}
        onDiscard={vi.fn()}
      />,
    );
    expect(screen.getByText(strings.voice.recovery.progress)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.voice.recovery.recover })).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.voice.recovery.discard })).toBeDisabled();
  });

  it('a network failure keeps the banner with the network copy and Tentar de novo', async () => {
    const onRecover = vi.fn().mockRejectedValue(new ApiError(0, 'network error'));
    render(
      <RecoveryBanner
        interrupted={[interrupted(1)]}
        ready={[]}
        recovering={false}
        onRecover={onRecover}
        onDiscard={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: strings.voice.recovery.recover }));
    expect(screen.getByRole('alert')).toHaveTextContent(strings.voice.recovery.network);
    expect(document.querySelector('.vs-recovery')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: strings.voice.transcribing.retry }));
    expect(onRecover).toHaveBeenCalledTimes(2);
  });

  it('Descartar asks for confirmation before deleting', async () => {
    const onDiscard = vi.fn(async () => undefined);
    render(
      <RecoveryBanner
        interrupted={[interrupted(1)]}
        ready={[]}
        recovering={false}
        onRecover={vi.fn()}
        onDiscard={onDiscard}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: strings.voice.recovery.discard }));
    expect(onDiscard).not.toHaveBeenCalled();
    expect(screen.getByText(strings.voice.recovery.discardConfirm)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: strings.voice.recovery.confirmDiscard }),
    );
    expect(onDiscard).toHaveBeenCalledWith(1);
  });
});
