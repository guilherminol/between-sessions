import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { strings } from '@/i18n';

import { SyncIndicator } from './SyncIndicator';

describe('SyncIndicator', () => {
  it('shows "no celular" for a queued note', () => {
    render(<SyncIndicator state="local" />);
    expect(screen.getByText(strings.inbox.chipLocal)).toBeInTheDocument();
  });

  it('shows "sincronizando…" while in flight', () => {
    render(<SyncIndicator state="syncing" />);
    expect(screen.getByText(strings.inbox.chipSyncing)).toBeInTheDocument();
  });
});
