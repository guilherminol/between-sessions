import type { ReactNode } from 'react';
import { Outlet } from 'react-router-dom';

import { AppHeader } from './AppHeader';
import { TabBar } from './TabBar';
import './shell.css';

export interface AppShellProps {
  children?: ReactNode;
}

/** Header + scrollable content + fixed bottom tab bar (Sketch 001 Variant D). */
export function AppShell({ children }: AppShellProps) {
  return (
    <div className="app-shell">
      <AppHeader />
      <main className="app-content">{children ?? <Outlet />}</main>
      <TabBar />
    </div>
  );
}
