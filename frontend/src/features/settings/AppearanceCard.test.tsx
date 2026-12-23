import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { APPEARANCE_STORAGE_KEY } from '@/lib/appearance';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';
import { mockSystemAppearance, resetAppearance } from '@/test/appearance';

import { AppearanceCard } from './AppearanceCard';

const copy = strings.settings.appearance;

function option(name: string): HTMLElement {
  return screen.getByRole('radio', { name });
}

function autoHint(theme: string): string {
  return interpolate(copy.autoHint, { theme });
}

describe('AppearanceCard', () => {
  beforeEach(() => {
    resetAppearance();
    mockSystemAppearance('light');
  });

  it('is a radiogroup of three options with Automático checked by default', () => {
    render(<AppearanceCard />);
    expect(screen.getByRole('region', { name: copy.title })).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: copy.label });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((radio) => radio.textContent)).toEqual([copy.auto, copy.light, copy.dark]);
    expect(option(copy.auto)).toHaveAttribute('aria-checked', 'true');
    expect(option(copy.light)).toHaveAttribute('aria-checked', 'false');
    expect(option(copy.dark)).toHaveAttribute('aria-checked', 'false');
    // Roving tabindex: only the checked option is a tab stop
    expect(option(copy.auto)).toHaveAttribute('tabindex', '0');
    expect(option(copy.light)).toHaveAttribute('tabindex', '-1');
    expect(option(copy.dark)).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText(autoHint(copy.nowLight))).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText(/Agora: claro\./)).toBeInTheDocument();
  });

  it('Escuro applies and persists the theme, moves the check and shows its hint', async () => {
    render(<AppearanceCard />);
    await userEvent.click(option(copy.dark));
    expect(document.documentElement).toHaveAttribute('data-appearance', 'dark');
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe('dark');
    expect(option(copy.dark)).toHaveAttribute('aria-checked', 'true');
    expect(option(copy.dark)).toHaveAttribute('tabindex', '0');
    expect(option(copy.auto)).toHaveAttribute('aria-checked', 'false');
    expect(option(copy.auto)).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText(copy.darkHint)).toBeInTheDocument();
  });

  it('Claro forces the light theme while the system is light and shows its hint', async () => {
    render(<AppearanceCard />);
    await userEvent.click(option(copy.light));
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe('light');
    expect(option(copy.light)).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(copy.lightHint)).toBeInTheDocument();
  });

  it('arrow keys move focus AND check the neighbouring option; Home and End go to the ends', async () => {
    const user = userEvent.setup();
    render(<AppearanceCard />);
    // Tab lands on the checked option (Automático); arrows go from Claro to Escuro
    option(copy.auto).focus();
    await user.keyboard('{ArrowRight}');
    expect(option(copy.light)).toHaveFocus();
    expect(option(copy.light)).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowRight}');
    expect(option(copy.dark)).toHaveFocus();
    expect(option(copy.dark)).toHaveAttribute('aria-checked', 'true');
    expect(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe('dark');
    expect(screen.getByText(copy.darkHint)).toBeInTheDocument();
    // Wraps around like a native radio group (APG)
    await user.keyboard('{ArrowDown}');
    expect(option(copy.auto)).toHaveFocus();
    expect(option(copy.auto)).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowUp}');
    expect(option(copy.dark)).toHaveFocus();
    expect(option(copy.dark)).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(option(copy.light)).toHaveFocus();
    expect(option(copy.light)).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Home}');
    expect(option(copy.auto)).toHaveFocus();
    expect(option(copy.auto)).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{End}');
    expect(option(copy.dark)).toHaveFocus();
    expect(option(copy.dark)).toHaveAttribute('aria-checked', 'true');
  });

  it('Automático follows the system appearance', () => {
    const system = mockSystemAppearance('light');
    render(<AppearanceCard />);
    expect(screen.getByText(autoHint(copy.nowLight))).toBeInTheDocument();
    act(() => system.set('dark'));
    expect(screen.getByText(autoHint(copy.nowDark))).toBeInTheDocument();
    expect(option(copy.auto)).toHaveAttribute('aria-checked', 'true');
  });
});
