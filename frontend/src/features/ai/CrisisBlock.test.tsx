import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { strings } from '@/i18n';

import { CrisisBlock } from './CrisisBlock';

const crisis = strings.ai.crisis;

describe('CrisisBlock', () => {
  it('is a region named Um apoio agora', () => {
    render(<CrisisBlock />);
    const region = screen.getByRole('region', { name: crisis.title });
    expect(region).toHaveAccessibleName('Um apoio agora');
    expect(region).toHaveClass('ai-crisis');
    expect(screen.getByRole('heading', { level: 3, name: crisis.title })).toHaveClass(
      'ai-crisis__title',
    );
  });

  it('carries the factual CVV block: the real tel link, the 24 h hint and the therapist line', () => {
    render(<CrisisBlock />);
    const region = screen.getByRole('region', { name: crisis.title });
    const link = within(region).getByRole('link');
    expect(link).toHaveAttribute('href', 'tel:188');
    expect(link).toHaveTextContent(crisis.phone);
    expect(link).toHaveTextContent('CVV · ligue 188');
    expect(region).toHaveTextContent(crisis.lead);
    expect(region).toHaveTextContent(crisis.phoneHint);
    expect(region).toHaveTextContent('(24 horas, todos os dias).');
    expect(region).toHaveTextContent(crisis.therapist);
    expect(within(region).getAllByRole('link')).toHaveLength(1);
  });

  it('has no buttons and nothing else: the tel link is the only action', () => {
    const { container } = render(<CrisisBlock />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(container.querySelectorAll('a, button, input, textarea, select, img')).toHaveLength(1);
    // exactly the contract copy: title, lead, link, hint, therapist
    expect(container.textContent).toBe(
      `${crisis.title}${crisis.lead} ${crisis.phone} ${crisis.phoneHint}${crisis.therapist}`,
    );
  });

  it('sits at the heading level of its surface', () => {
    render(<CrisisBlock headingLevel={4} />);
    expect(screen.getByRole('heading', { level: 4, name: crisis.title })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
  });

  it('labels each instance with its own id', () => {
    render(
      <>
        <CrisisBlock />
        <CrisisBlock />
      </>,
    );
    const regions = screen.getAllByRole('region', { name: crisis.title });
    expect(regions).toHaveLength(2);
    expect(regions[0]).not.toHaveAttribute(
      'aria-labelledby',
      regions[1]?.getAttribute('aria-labelledby') ?? '',
    );
  });
});

describe('ai.css · crisis block', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/ai/ai.css'), 'utf8');

  it('keeps the crisis block factual and discreet on tokens: subtle surface, strong border, serif title', () => {
    expect(css).toMatch(/\.ai-crisis\s*\{[^}]*border:\s*1px solid var\(--color-border-strong\)/);
    expect(css).toMatch(/\.ai-crisis__title\s*\{[^}]*font-family:\s*var\(--font-serif\)/);
    expect(css).not.toMatch(/#[0-9A-Fa-f]{3,6}\b|rgba?\(/);
  });

  it('extends the tel link hit area to a touch target without breaking the paragraph line', () => {
    // padding grows the clickable box of the inline link; the negative margin keeps the line height
    expect(css).toMatch(
      /\.ai-crisis__body a\s*\{[^}]*padding:\s*var\(--space-3\) 0;[^}]*margin:\s*calc\(-1 \* var\(--space-3\)\) 0;/s,
    );
  });
});
