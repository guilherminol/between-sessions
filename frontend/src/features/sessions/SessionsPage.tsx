import { strings } from '@/i18n';

import './sessions.css';

/** Clean initial state for Phase 3 (agenda, timeline and post-session arrive later). */
export function SessionsPage() {
  return (
    <section className="sess">
      <h2 className="sess__title">{strings.sessions.title}</h2>
      <div className="sess-header">
        <h3 className="sess-header__heading">{strings.sessions.heading}</h3>
        <p className="sess-header__body">{strings.sessions.body}</p>
      </div>
    </section>
  );
}
