import { NavLink } from 'react-router-dom';

import { strings } from '@/i18n';

const tabs = [
  { to: '/', label: strings.shell.tabs.inbox, end: true },
  { to: '/sessions', label: strings.shell.tabs.sessions, end: false },
  { to: '/settings', label: strings.shell.tabs.settings, end: false },
] as const;

/** Fixed bottom navigation: Caderno · Sessões · Ajustes (aria-current on the active tab). */
export function TabBar() {
  return (
    <nav className="bottom-tabs" aria-label={strings.shell.tabBarLabel}>
      {tabs.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end={tab.end} className="btab" aria-label={tab.label}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
