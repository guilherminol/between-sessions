import { strings } from '@/i18n';
import { formatPtBRDate } from '@/lib/datetime';

/** App name in serif + today's date in pt-BR. */
export function AppHeader() {
  return (
    <header className="app-header">
      <h1 className="app-header__brand">{strings.shell.appName}</h1>
      <p className="app-header__date">{formatPtBRDate(new Date())}</p>
    </header>
  );
}
