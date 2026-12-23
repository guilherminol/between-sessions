import { useEffect, useState } from 'react';

import { strings } from '@/i18n';

import { countNotes } from '@/features/inbox/api';

import './sessions.css';

/** Clean initial state for Phase 3: static copy at once, agenda count when the request settles. */
export function SessionsPage() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    countNotes('para_levar')
      .then((n) => {
        if (active) setCount(n);
      })
      .catch(() => {
        if (active) setCount(null); // failure keeps the static copy, no banner on this tab
      });
    return () => {
      active = false;
    };
  }, []);

  const body =
    count === null
      ? strings.sessions.bodyWithoutCount
      : strings.sessions.bodyWithCount.replace('{n}', String(count));

  return (
    <section className="sess">
      <h2 className="sess__title">{strings.sessions.title}</h2>
      <div className="sess-header">
        <h3 className="sess-header__heading">{strings.sessions.heading}</h3>
        <p className="sess-header__body">{body}</p>
      </div>
    </section>
  );
}
