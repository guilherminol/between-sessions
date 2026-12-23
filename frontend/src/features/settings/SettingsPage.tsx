import { SettingsAuthPanel } from '@/features/auth/SettingsAuthPanel';
import { strings } from '@/i18n';

import { AppearanceCard } from './AppearanceCard';

import '../sessions/sessions.css';
import './settings.css';

/**
 * Ajustes: title and lede, then the cards access panel (plan 01-02), appearance (Sketch 006)
 * and the privacy placeholder reserved for Phase 5, each with the same breathing room.
 */
export function SettingsPage() {
  return (
    <section className="settings">
      <div className="settings__head">
        <h2 className="settings__title">{strings.settings.title}</h2>
        <p className="settings__lede">{strings.settings.lede}</p>
      </div>
      <SettingsAuthPanel />
      <AppearanceCard />
      <div className="sess-header">
        <h3 className="sess-header__heading">{strings.settings.privacyTitle}</h3>
        <p className="sess-header__body">{strings.settings.privacyNote}</p>
      </div>
    </section>
  );
}
