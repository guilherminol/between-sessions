import { strings } from '@/i18n';

import './error-banner.css';

export interface ErrorBannerProps {
  kind: 'network' | 'generic';
  onRetry?: () => void;
}

/** Calm role=alert banner with the contract copy and Tentar de novo (never shown while loading). */
export function ErrorBanner({ kind, onRetry }: ErrorBannerProps) {
  return (
    <div className="error-banner" role="alert">
      <svg
        className="error-banner__icon"
        viewBox="0 0 20 20"
        width="20"
        height="20"
        aria-hidden="true"
      >
        <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 5.5v5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="10" cy="14" r="1" fill="currentColor" />
      </svg>
      <p className="error-banner__text">
        {kind === 'network' ? strings.common.errors.network : strings.common.errors.generic}
      </p>
      {onRetry ? (
        <button type="button" className="ed-type error-banner__retry" onClick={onRetry}>
          {strings.common.retry}
        </button>
      ) : null}
    </div>
  );
}
