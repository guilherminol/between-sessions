import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { strings } from '@/i18n';

import { TabBar } from './TabBar';

describe('TabBar', () => {
  it('renders three tabs from i18n with aria-current on the active one', () => {
    render(
      <MemoryRouter initialEntries={['/sessions']}>
        <TabBar />
      </MemoryRouter>,
    );
    const nav = screen.getByRole('navigation', { name: strings.shell.tabBarLabel });
    const links = within(nav).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Caderno', 'Sessões', 'Ajustes']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/', '/sessions', '/settings']);
    expect(links[1]).toHaveAttribute('aria-current', 'page');
    expect(links[0]).not.toHaveAttribute('aria-current');
  });
});
