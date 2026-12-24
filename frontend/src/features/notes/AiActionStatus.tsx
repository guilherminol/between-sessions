import type { ReactNode } from 'react';

import { CrisisBlock } from '@/features/ai/CrisisBlock';
import { strings } from '@/i18n';

import type { AiActionState, NeedsConsent } from './useAiAction';

/** The non-result outcomes: crisis block, refused copy, error copy (never the model's text). */
export function AiActionStatus({
  state,
  children,
}: {
  state: AiActionState<unknown>;
  /** The result to show when the action is done. */
  children?: ReactNode;
}) {
  switch (state.status) {
    case 'crisis':
      return <CrisisBlock />;
    case 'refused':
      return (
        <p className="ns__error" role="alert">
          {strings.ai.status.refused}
        </p>
      );
    case 'error':
      return (
        <p className="ns__error" role="alert">
          {strings.ai.status.error}
        </p>
      );
    case 'done':
      return <>{children}</>;
    default:
      return null;
  }
}

/** The hint shown under a ✦ row while consent is missing (D-06: `Agora não` leaves them off). */
export function ConsentRequiredHint({ given }: Pick<NeedsConsent, 'given'>) {
  if (given !== false) return null;
  return (
    <p className="ns__hint" role="alert">
      {strings.ai.status.consentRequired}
    </p>
  );
}
