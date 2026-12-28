import { useId, useState } from 'react';

import { SettingsAuthPanel } from '@/features/auth/SettingsAuthPanel';
import { ConsentGate } from '@/features/ai/ConsentGate';
import { PrivacyCard } from '@/features/privacy/PrivacyCard';
import { TransparencyDrawer } from '@/features/privacy/TransparencyDrawer';
import { strings } from '@/i18n';

import { AiCard } from './AiCard';
import { AppearanceCard } from './AppearanceCard';

import '../sessions/sessions.css';
import './settings.css';

/**
 * Ajustes: title and lede, then the cards access panel (plan 01-02), appearance (Sketch 006),
 * Privacidade e dados (Sketch 009, C11) and the IA transparency card (Sketch 008, C2), each with
 * the same breathing room. The page owns the two doors the privacy card opens — the transparency
 * drawer (C12), mounted beside the column as a fixed sheet, and the erase dialog (C13) — and the
 * consent gate (C1) for the `Autorizar a IA` path of the IA card.
 */
export function SettingsPage() {
  /** The two doors of the privacy card; the drawer's id is the `aria-controls` of its row button. */
  const [doors, setDoors] = useState({ transparency: false, erase: false });
  const drawerId = useId();

  return (
    <>
      <section className="settings">
        <div className="settings__head">
          <h2 className="settings__title">{strings.settings.title}</h2>
          <p className="settings__lede">{strings.settings.lede}</p>
        </div>
        <SettingsAuthPanel />
        <AppearanceCard />
        <PrivacyCard
          transparencyOpen={doors.transparency}
          transparencyId={drawerId}
          onOpenTransparency={() =>
            setDoors((open) => ({ ...open, transparency: !open.transparency }))
          }
          eraseOpen={doors.erase}
          onOpenErase={() => setDoors((open) => ({ ...open, erase: true }))}
          onCloseErase={() => setDoors((open) => ({ ...open, erase: false }))}
        />
        <AiCard />
        <ConsentGate />
      </section>
      {doors.transparency ? (
        <TransparencyDrawer
          id={drawerId}
          onClose={() => setDoors((open) => ({ ...open, transparency: false }))}
        />
      ) : null}
    </>
  );
}
