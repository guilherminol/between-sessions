import { SettingsAuthPanel } from '@/features/auth/SettingsAuthPanel';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { strings } from '@/i18n';

import { AiCard } from './AiCard';
import { AppearanceCard } from './AppearanceCard';

import '../sessions/sessions.css';
import './settings.css';

/**
 * Ajustes: title and lede, then the cards access panel (plan 01-02), appearance (Sketch 006),
 * the Privacidade e dados heading (its card arrives with plan 05-07) and the IA transparency
 * card (Sketch 008, C2), each with the same breathing room. The consent gate (C1) lives on the
 * page for the `Autorizar a IA` path of the IA card.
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
        <h3 className="sess-header__heading">{strings.privacy.title}</h3>
      </div>
      <AiCard />
      <ConsentGate />
    </section>
  );
}
