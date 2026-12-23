import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';

import { clearLocalData } from '@/features/inbox/idb';
import { strings } from '@/i18n';
import { formatDayMonth } from '@/lib/datetime';
import { interpolate } from '@/lib/format';

import {
  changePassword,
  listCredentials,
  logout,
  registerOptions,
  registerVerify,
  removeCredential,
  type Credential,
} from './api';
import './auth.css';
import { registerPasskey } from './webauthn';

const MIN_PASSWORD = 10;

type PanelError = 'load' | 'add' | 'remove' | 'password' | 'generic' | 'network' | null;

function panelErrorCopy(kind: Exclude<PanelError, null>): string {
  switch (kind) {
    case 'load':
      return strings.common.errors.generic;
    case 'add':
      return strings.auth.panel.addFailed;
    case 'remove':
      return strings.auth.panel.removeFailed;
    case 'password':
      return strings.auth.errors.wrongPassword;
    case 'network':
      return strings.auth.errors.network;
    default:
      return strings.auth.errors.generic;
  }
}

/** "Adicionada em 22 dez" for a passkey row; empty when the creation date cannot be read. */
function passkeyAddedOn(credential: Credential): string {
  const created = new Date(credential.created_at);
  if (Number.isNaN(created.getTime())) return '';
  return interpolate(strings.settings.passkeyAddedOn, { date: formatDayMonth(created) });
}

/** Ajustes › Acesso: passkeys, password and session (copy identical with zero, one or many passkeys). */
export function SettingsAuthPanel() {
  const navigate = useNavigate();
  const [credentials, setCredentials] = useState<Credential[] | null>(null);
  const [error, setError] = useState<PanelError>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setCredentials(await listCredentials());
    } catch {
      setError('load');
      setCredentials([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listCredentials()
      .then((rows) => {
        if (active) setCredentials(rows);
      })
      .catch(() => {
        if (active) {
          setError('load');
          setCredentials([]);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const addPasskey = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const options = await registerOptions();
      const attestation = await registerPasskey(options);
      await registerVerify(attestation);
      await load();
    } catch {
      setError('add');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (credential: Credential) => {
    if (!window.confirm(strings.auth.panel.removeConfirm)) return;
    setError(null);
    setNotice(null);
    try {
      await removeCredential(credential.id);
      await load();
    } catch {
      setError('remove');
    }
  };

  const leave = async (all: boolean) => {
    const confirmed = window.confirm(
      all ? strings.auth.panel.logoutAllConfirm : strings.auth.panel.logoutConfirm,
    );
    if (!confirmed) return;
    try {
      await logout(all);
    } finally {
      await clearLocalData(); // no draft or queued note stays on a shared device (PRV-03)
      navigate('/login', { replace: true });
    }
  };

  return (
    <section className="panel" aria-label={strings.auth.panel.title}>
      <h3 className="panel__heading">{strings.auth.panel.title}</h3>

      <div className="panel__block">
        <h4 className="panel__subheading">{strings.auth.panel.passkeysHeading}</h4>
        {credentials === null ? (
          <p className="panel__muted" aria-busy="true">
            {strings.auth.panel.loading}
          </p>
        ) : credentials.length === 0 ? (
          <div className="panel__empty">
            <p className="panel__empty-title">{strings.auth.panel.emptyPasskeysTitle}</p>
            <p className="panel__muted">{strings.auth.panel.emptyPasskeysBody}</p>
          </div>
        ) : (
          <ul className="panel__list">
            {credentials.map((credential) => {
              const addedOn = passkeyAddedOn(credential);
              return (
                <li key={credential.id} className="panel__row">
                  <span className="panel__row-name">
                    {credential.name}
                    {addedOn ? <span className="panel__row-meta">{addedOn}</span> : null}
                  </span>
                  <button
                    type="button"
                    className="panel__danger"
                    onClick={() => void remove(credential)}
                  >
                    {strings.auth.panel.remove}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <button type="button" className="ed-type" disabled={busy} onClick={() => void addPasskey()}>
          {strings.auth.panel.addPasskey}
        </button>
      </div>

      <PasswordForm
        onError={(kind) => setError(kind)}
        onSaved={() => setNotice(strings.auth.panel.passwordChanged)}
      />

      <div className="panel__block panel__actions">
        <button type="button" className="ed-type" onClick={() => void leave(false)}>
          {strings.auth.panel.logout}
        </button>
        <button type="button" className="panel__danger" onClick={() => void leave(true)}>
          {strings.auth.panel.logoutAll}
        </button>
      </div>

      {error ? (
        <p className="panel__error" role="alert">
          {panelErrorCopy(error)}
        </p>
      ) : null}
      {notice ? <p className="panel__notice">{notice}</p> : null}
    </section>
  );
}

function PasswordForm({
  onSaved,
  onError,
}: {
  onSaved: () => void;
  onError: (kind: PanelError) => void;
}) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  const valid = current.length > 0 && next.length >= MIN_PASSWORD && next === confirm;

  if (!open) {
    return (
      <div className="panel__block">
        <h4 className="panel__subheading">{strings.auth.panel.passwordHeading}</h4>
        <button type="button" className="ed-type" onClick={() => setOpen(true)}>
          {strings.auth.panel.changePassword}
        </button>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setOpen(false);
      onSaved();
    } catch (err) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? (err as { status: number }).status
          : 0;
      onError(status === 401 ? 'password' : status === 0 ? 'network' : 'generic');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="panel__block auth__form" onSubmit={(e) => void submit(e)} noValidate>
      <h4 className="panel__subheading">{strings.auth.panel.passwordHeading}</h4>
      <label className="panel__label" htmlFor="current-password">
        {strings.auth.panel.currentPassword}
      </label>
      <input
        id="current-password"
        className="panel__input"
        type="password"
        autoComplete="current-password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
      />
      <label className="panel__label" htmlFor="new-password">
        {strings.auth.panel.newPassword}
      </label>
      <input
        id="new-password"
        className="panel__input"
        type="password"
        autoComplete="new-password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
      />
      <label className="panel__label" htmlFor="confirm-new-password">
        {strings.auth.panel.confirmNewPassword}
      </label>
      <input
        id="confirm-new-password"
        className="panel__input"
        type="password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        aria-invalid={confirm && confirm !== next ? true : undefined}
      />
      {confirm && confirm !== next ? (
        <p className="panel__error" role="alert">
          {strings.auth.panel.passwordMismatch}
        </p>
      ) : null}
      <button type="submit" className="ed-type" disabled={!valid || busy}>
        {busy ? strings.auth.panel.saving : strings.auth.panel.savePassword}
      </button>
    </form>
  );
}
