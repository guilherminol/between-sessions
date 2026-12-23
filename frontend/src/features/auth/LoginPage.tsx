import { strings } from '@/i18n';

import './auth.css';

/** Placeholder until plan 01-02 builds the setup and login screens. */
export function LoginPage() {
  return (
    <div className="auth">
      <h1 className="auth__title">{strings.auth.title}</h1>
      <p className="auth__note">{strings.auth.notConfigured}</p>
    </div>
  );
}
