/** The chosen view of the Sessões tab survives a reload through sessionStorage (D-01). */
export const SESSIONS_VIEW_KEY = 'entre-sessoes:sessions-view';

export type SessionsView = 'agenda' | 'timeline';

/** Anything unknown (or a blocked storage) reads as Pauta. */
export function readStoredView(): SessionsView {
  try {
    return sessionStorage.getItem(SESSIONS_VIEW_KEY) === 'timeline' ? 'timeline' : 'agenda';
  } catch {
    return 'agenda';
  }
}

export function storeView(view: SessionsView): void {
  try {
    sessionStorage.setItem(SESSIONS_VIEW_KEY, view);
  } catch {
    // storage blocked (private mode): the view simply does not survive a reload
  }
}
