import { useId } from 'react';

import { strings } from '@/i18n';

import './ai.css';

export interface CrisisBlockProps {
  /** Heading level of the title inside its surface (h3, like a note-sheet section, by default). */
  headingLevel?: 2 | 3 | 4;
}

/**
 * C9 · the crisis block (D-07): the only thing a feature shows when the backend answers
 * `crisis: true`. Factual and discreet — the CVV as a real `tel:` link (24 h, free, confidential)
 * and the reminder to talk to the therapist or someone trusted. Never advice, never a button.
 */
export function CrisisBlock({ headingLevel = 3 }: CrisisBlockProps) {
  const titleId = useId();
  const crisis = strings.ai.crisis;
  const Heading = headingLevel === 2 ? 'h2' : headingLevel === 4 ? 'h4' : 'h3';

  return (
    <section className="ai-crisis" role="region" aria-labelledby={titleId}>
      <Heading className="ai-crisis__title" id={titleId}>
        {crisis.title}
      </Heading>
      <div className="ai-crisis__body">
        <p>
          {crisis.lead} <a href={crisis.phoneHref}>{crisis.phone}</a> {crisis.phoneHint}
        </p>
        <p>{crisis.therapist}</p>
      </div>
    </section>
  );
}
