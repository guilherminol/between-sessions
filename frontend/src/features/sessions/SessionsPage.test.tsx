import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';

import * as inboxApi from '@/features/inbox/api';

import { SessionsPage } from './SessionsPage';

describe('SessionsPage', () => {
  it('renders the static heading and the sentence with the agenda count', async () => {
    vi.spyOn(inboxApi, 'countNotes').mockResolvedValue(3);
    render(<SessionsPage />);
    expect(screen.getByRole('heading', { name: strings.sessions.heading })).toBeInTheDocument();
    expect(await screen.findByText(/3 nota\(s\) para levar/)).toBeInTheDocument();
  });

  it('keeps the static copy and shows no banner when the count fails', async () => {
    vi.spyOn(inboxApi, 'countNotes').mockRejectedValue(new Error('network error'));
    render(<SessionsPage />);
    expect(screen.getByText(strings.sessions.bodyWithoutCount)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
