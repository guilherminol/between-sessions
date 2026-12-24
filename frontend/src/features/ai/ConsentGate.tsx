import { useEffect, useId, useRef } from 'react';

import { Button } from '@/components/ui/Button';
import { useFocusTrap } from '@/features/voice/ui/useFocusTrap';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { providerName } from './api';
import { getAiConsentState, useAiConsent } from './useAiConsent';

import '../voice/ui/voice.css';
import './ai.css';

/**
 * C1 · the highlighted LGPD consent (Sketch 008): an `alertdialog` centred over any surface,
 * with the 2 px primary border, the eyebrow, the serif title, the three facts (what is sent, to
 * whom, what never happens) and the legal line. The "who" sentence follows the active provider:
 * external (no retention) or local (nothing leaves).
 *
 * Mount once per surface: `<ConsentGate />` reads the store and renders nothing while the gate
 * is closed. Focus lands on `Entendi e autorizo`, Tab stays inside, Escape is `Agora não`, and
 * focus returns to the element that opened it (the store's `opener`).
 */
export function ConsentGate() {
  const { status, gateOpen, saving, error, accept, decline } = useAiConsent();
  const titleId = useId();
  const bodyId = useId();
  const errorId = useId();
  const cardRef = useRef<HTMLDivElement>(null);

  // The opener is remembered by the store when the gate opens; focus goes back to it on close.
  useEffect(() => {
    if (!gateOpen) return;
    const opener = getAiConsentState().opener;
    return () => {
      opener?.focus();
    };
  }, [gateOpen]);

  useFocusTrap(cardRef, gateOpen, decline);

  // The store only opens the gate with a known status (the recipient is named in the facts).
  if (!gateOpen || status === null) return null;

  const consent = strings.ai.consent;
  const provider = providerName(status.provider);
  const who = status.local
    ? interpolate(consent.whoBodyLocal, { provider })
    : interpolate(consent.whoBodyExternal, { provider });

  return (
    <div className="vs-root ai-gate">
      <div className="vs-backdrop" aria-hidden="true" />
      <div
        className="ai-consent"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={error ? `${bodyId} ${errorId}` : bodyId}
        aria-busy={saving || undefined}
        ref={cardRef}
      >
        <span className="ai-consent__eyebrow">{consent.eyebrow}</span>
        <h2 className="ai-consent__title" id={titleId}>
          {consent.title}
        </h2>
        <div className="ai-consent__body" id={bodyId}>
          <p>
            <strong>{consent.sendTitle}</strong> {consent.sendBody}
          </p>
          <p>
            <strong>{consent.whoTitle}</strong> {who}
          </p>
          <p>
            <strong>{consent.neverTitle}</strong> {consent.neverBody}
          </p>
          <p className="ai-consent__legal">{consent.legal}</p>
        </div>
        {error ? (
          <p className="ai-consent__error" id={errorId} role="alert">
            {consent.error}
          </p>
        ) : null}
        {/* DOM order: the primary first (focus lands on it); the row is reversed so it sits on
            the right, next to the quiet Agora não, as in the sketch. */}
        <div className="ai-consent__row">
          <Button
            variant="primary"
            onClick={() => void accept()}
            disabled={saving}
            aria-busy={saving || undefined}
          >
            {saving ? consent.saving : consent.accept}
          </Button>
          <Button variant="secondary" onClick={decline} disabled={saving}>
            {consent.decline}
          </Button>
        </div>
      </div>
    </div>
  );
}
