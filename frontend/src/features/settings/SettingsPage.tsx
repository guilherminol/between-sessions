import { SettingsAuthPanel } from '@/features/auth/SettingsAuthPanel';
import { strings } from '@/i18n';

import '../sessions/sessions.css';

/** Ajustes: access panel (plan 01-02) + the privacy placeholder reserved for Phase 5. */
export function SettingsPage() {
  return (
    <section className="settings">
      <h2 className="settings__title">{strings.settings.title}</h2>
      <SettingsAuthPanel />
      <div className="sess-header">
        <h3 className="sess-header__heading">{strings.settings.privacyTitle}</h3>
        <p className="sess-header__body">{strings.settings.privacyNote}</p>
      </div>
    </section>
  );
}
