import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import { ErrorBanner } from './ErrorBanner';

describe('ErrorBanner', () => {
  it('renders the network copy in a role=alert with Tentar de novo calling onRetry', async () => {
    const onRetry = vi.fn();
    render(<ErrorBanner kind="network" onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(strings.common.errors.network);
    await userEvent.click(screen.getByRole('button', { name: strings.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders the generic copy without a retry button when no handler is given', () => {
    render(<ErrorBanner kind="generic" />);
    expect(screen.getByRole('alert')).toHaveTextContent(strings.common.errors.generic);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
