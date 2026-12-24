/**
 * C11 · the Pauta grouped by theme (Sketch 008, plan 04-04): one `section` per theme, named by
 * it, with the serif title, the count and the same agenda item buttons as the chronological
 * list (the card is the button, its content is the accessible name). Presentational: the view
 * hands over a checked partition, and the guard below keeps the component honest on its own —
 * a grouping that leaves an item out or shows one twice renders nothing (AIS-04).
 */
import { type SessionNote } from './api';
import { AgendaItemCard } from './shared';
import { isPartition, themeCount, type ThemeGroup } from './themes';

export interface ThemeGroupsProps {
  /** The themes as the backend answered them (every agenda item exactly once). */
  groups: ReadonlyArray<ThemeGroup>;
  /** The current agenda items; the groups reference them by id. */
  items: ReadonlyArray<SessionNote>;
  /** The session a `rola` item rolled from when the note does not say it (the chip `Rolou da #N`). */
  rolledFrom?: number | null;
  onOpenNote: (id: number) => void;
}

export function ThemeGroups({ groups, items, rolledFrom = null, onOpenNote }: ThemeGroupsProps) {
  const ids = items.map((note) => note.id);
  if (!isPartition(groups, ids)) return null;
  const byId = new Map(items.map((note) => [note.id, note] as const));

  // Titles come from the model and need not be unique: the index keeps the keys apart
  return (
    <div className="theme-groups">
      {groups.map((group, index) => (
        <section key={`${index}:${group.title}`} className="theme-group" aria-label={group.title}>
          <h4 className="theme-group__title">
            {group.title}
            <span className="theme-group__count">{themeCount(group.note_ids.length)}</span>
          </h4>
          <ul className="agenda-items">
            {group.note_ids.map((id) => {
              const note = byId.get(id);
              // Unreachable past the partition check; the lookup keeps the types honest
              if (!note) return null;
              return (
                <AgendaItemCard
                  key={id}
                  note={note}
                  rolledFrom={note.appointment_id ?? rolledFrom}
                  onOpen={onOpenNote}
                />
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
