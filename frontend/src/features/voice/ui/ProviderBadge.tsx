import { strings } from '@/i18n';

import { providerLabel } from './providerLabel';

export interface ProviderBadgeProps {
  provider: string | null;
}

/** Small uppercase pill naming who transcribes (D-10). */
export function ProviderBadge({ provider }: ProviderBadgeProps) {
  if (!provider) return null;
  return (
    <span className="vs-badge" title={strings.voice.provider.title}>
      {providerLabel(provider)}
    </span>
  );
}
