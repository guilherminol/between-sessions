import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { strings } from '@/i18n';
import { formatPtBRDate } from '@/lib/datetime';

import { AppHeader } from './AppHeader';

describe('AppHeader', () => {
  it("shows the app name in serif and today's date in pt-BR", () => {
    render(<AppHeader />);
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent(strings.shell.appName);
    expect(heading.className).toContain('app-header__brand');
    expect(screen.getByText(formatPtBRDate(new Date()))).toBeInTheDocument();
  });
});
