import { useRef, type KeyboardEvent } from 'react';

import { strings } from '@/i18n';
import { type AppearancePreference, useAppearance } from '@/lib/appearance';
import { interpolate } from '@/lib/format';

const OPTIONS: ReadonlyArray<AppearancePreference> = ['auto', 'light', 'dark'];

function optionLabel(option: AppearancePreference): string {
  switch (option) {
    case 'auto':
      return strings.settings.appearance.auto;
    case 'light':
      return strings.settings.appearance.light;
    case 'dark':
      return strings.settings.appearance.dark;
  }
}

/** Ajustes › Aparência: Automático / Claro / Escuro as a segmented radio group (Sketch 006). */
export function AppearanceCard() {
  const { preference, resolved, setPreference } = useAppearance();
  const seg = useRef<HTMLDivElement>(null);

  let hint: string;
  if (preference === 'auto') {
    hint = interpolate(strings.settings.appearance.autoHint, {
      theme:
        resolved === 'dark'
          ? strings.settings.appearance.nowDark
          : strings.settings.appearance.nowLight,
    });
  } else if (preference === 'light') {
    hint = strings.settings.appearance.lightHint;
  } else {
    hint = strings.settings.appearance.darkHint;
  }

  // Radio group keys (APG): the arrows move focus AND check, wrapping at the ends; Home and End
  // go to the first and last option. The checked option is the group's single tab stop.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const current = OPTIONS.indexOf(preference);
    const last = OPTIONS.length - 1;
    let next: number;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        next = current <= 0 ? last : current - 1;
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        next = current >= last ? 0 : current + 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    e.preventDefault();
    const target = OPTIONS[next];
    if (target === undefined) return;
    setPreference(target);
    // Focus follows the selection now; React then re-renders the roving tabindex around it.
    const button = seg.current?.children[next];
    if (button instanceof HTMLButtonElement) button.focus();
  };

  return (
    <section className="panel" aria-label={strings.settings.appearance.title}>
      <h3 className="panel__heading">{strings.settings.appearance.title}</h3>
      <div className="panel__block">
        <div
          ref={seg}
          className="seg"
          role="radiogroup"
          aria-label={strings.settings.appearance.label}
          onKeyDown={onKeyDown}
        >
          {OPTIONS.map((option) => {
            const checked = option === preference;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                className="seg__option"
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                onClick={() => setPreference(option)}
              >
                {optionLabel(option)}
              </button>
            );
          })}
        </div>
        <p className="panel__hint" aria-live="polite">
          {hint}
        </p>
      </div>
    </section>
  );
}
