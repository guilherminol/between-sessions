/** Keyboard pattern of the Sessões radio groups, copied from Ajustes › Aparência (Sketch 006). */
import { type KeyboardEvent, type RefObject } from 'react';

/**
 * APG radio-group keys: the arrows move focus AND check, wrapping at the ends; Home and End go to
 * the first and last option. The group's children must be its radio buttons (focus follows the
 * selection; React then re-renders the roving tabindex around it).
 */
export function useRadioGroupKeys(
  ref: RefObject<HTMLDivElement | null>,
  count: number,
  selectedIndex: number,
  onSelect: (index: number) => void,
): (e: KeyboardEvent<HTMLDivElement>) => void {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    let next: number;
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        next = selectedIndex <= 0 ? count - 1 : selectedIndex - 1;
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        next = selectedIndex >= count - 1 ? 0 : selectedIndex + 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    onSelect(next);
    const button = ref.current?.children[next];
    if (button instanceof HTMLButtonElement) button.focus();
  };
}

/** Roving tabindex: the checked option is the group's tab stop; the first one when nothing is checked. */
export function radioTabIndex(checked: boolean, index: number, anyChecked: boolean): number {
  if (checked) return 0;
  return !anyChecked && index === 0 ? 0 : -1;
}
