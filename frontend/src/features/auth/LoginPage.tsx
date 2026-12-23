import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { strings } from '@/i18n';

import {
  authenticateOptions,
  authenticateVerify,
  authErrorKind,
  getStatus,
  login,
  registerOptions,
  registerVerify,
  setup,
} from './api';
import './auth.css';
import { authenticatePasskey, registerPasskey } from './webauthn';

const MIN_PASSWORD = 10;

type Mode = 'loading' | 'setup' | 'login';
export type AuthErrorKind =
  'wrongPassword' | 'tooManyAttempts' | 'network' | 'secret' | 'exists' | 'passkey' | 'generic';

function errorCopy(kind: AuthErrorKind): string {
  switch (kind) {
    case 'wrongPassword':
      return strings.auth.errors.wrongPassword;
    case 'tooManyAttempts':
      return strings.auth.errors.tooManyAttempts;
    case 'network':
      return strings.auth.errors.network;
    case 'secret':
      return strings.auth.setup.secretRejected;
    case 'exists':
      return strings.auth.setup.alreadyExists;
    case 'passkey':
      return strings.auth.errors.passkeyFailed;
    default:
      return strings.auth.errors.generic;
  }
}

function statusOf(err: unknown): number | null {
  return typeof err === 'object' && err !== null && 'status' in err
    ? (err as { status: number }).status
    : null;
}

/** Maps a failed call to an error kind; 401 means `on401` (wrong password or passkey). */
function kindFrom(err: unknown, on401: AuthErrorKind, on403?: AuthErrorKind): AuthErrorKind {
  const status = statusOf(err);
  if (status === 403 && on403) return on403;
  if (status === 409) return 'exists';
  const kind = authErrorKind(err);
  if (kind === 'wrongPassword') return on401;
  if (kind === 'tooManyAttempts') return 'tooManyAttempts';
  if (kind === 'network') return 'network';
  return 'generic';
}

function ErrorLine({ kind }: { kind: AuthErrorKind | null }) {
  if (!kind) return null;
  return (
    <p className="auth__error" role="alert">
      {errorCopy(kind)}
    </p>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('loading');
  const [hasPasskey, setHasPasskey] = useState(false);

  useEffect(() => {
    getStatus()
      .then((status) => {
        if (status.authenticated) {
          navigate('/', { replace: true });
          return;
        }
        setHasPasskey(status.has_passkey);
        setMode(status.setup_required ? 'setup' : 'login');
      })
      .catch(() => setMode('login'));
  }, [navigate]);

  const enter = () => navigate('/', { replace: true });

  if (mode === 'loading') {
    return (
      <div className="auth" aria-busy="true">
        <h1 className="auth__title">{strings.auth.title}</h1>
      </div>
    );
  }
  if (mode === 'setup') {
    return <SetupForm onDone={enter} />;
  }
  return <LoginForm onDone={enter} hasPasskey={hasPasskey} onNeedsSetup={() => setMode('setup')} />;
}

function AuthShell({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="auth">
      <h1 className="auth__title">{title}</h1>
      {note ? <p className="auth__note">{note}</p> : null}
      {children}
    </div>
  );
}

function SetupForm({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [secret, setSecret] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorKind | null>(null);

  const valid = password.length >= MIN_PASSWORD && password === confirm && secret.trim().length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await setup(secret.trim(), password);
      setStep(2);
    } catch (err) {
      setError(kindFrom(err, 'secret', 'secret'));
    } finally {
      setBusy(false);
    }
  };

  if (step === 2) {
    return <PasskeyStep onDone={onDone} />;
  }

  return (
    <AuthShell title={strings.auth.setup.heading} note={strings.auth.setup.intro}>
      <form className="auth__form" onSubmit={(e) => void submit(e)} noValidate>
        <TextField
          label={strings.auth.setup.setupSecretLabel}
          name="setup_secret"
          type="password"
          autoComplete="off"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
        />
        <TextField
          label={strings.auth.setup.passwordLabel}
          name="new_password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={
            password && password.length < MIN_PASSWORD ? strings.auth.setup.tooShort : undefined
          }
        />
        <TextField
          label={strings.auth.setup.confirmPasswordLabel}
          name="confirm_password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={confirm && confirm !== password ? strings.auth.setup.mismatch : undefined}
        />
        <ErrorLine kind={error} />
        <Button variant="primary" type="submit" disabled={!valid || busy}>
          {busy ? strings.auth.setup.creating : strings.auth.setup.continue}
        </Button>
      </form>
    </AuthShell>
  );
}

function PasskeyStep({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorKind | null>(null);

  const register = async () => {
    setBusy(true);
    setError(null);
    try {
      const options = await registerOptions();
      const attestation = await registerPasskey(options);
      await registerVerify(attestation);
      onDone();
    } catch (err) {
      setError(kindFrom(err, 'passkey'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={strings.auth.passkeyStep.heading} note={strings.auth.passkeyStep.body}>
      <ErrorLine kind={error} />
      <div className="auth__actions">
        <Button variant="primary" disabled={busy} onClick={() => void register()}>
          {strings.auth.passkeyStep.register}
        </Button>
        <Button variant="subtle" onClick={onDone}>
          {strings.auth.passkeyStep.skip}
        </Button>
      </div>
    </AuthShell>
  );
}

function LoginForm({
  onDone,
  hasPasskey,
  onNeedsSetup,
}: {
  onDone: () => void;
  hasPasskey: boolean;
  onNeedsSetup: () => void;
}) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorKind | null>(null);
  const [passkeyError, setPasskeyError] = useState<AuthErrorKind | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(password);
      onDone();
    } catch (err) {
      if (statusOf(err) === 404) onNeedsSetup();
      else setError(kindFrom(err, 'wrongPassword'));
    } finally {
      setBusy(false);
    }
  };

  const enterWithPasskey = async () => {
    setBusy(true);
    setPasskeyError(null);
    try {
      const options = await authenticateOptions();
      const assertion = await authenticatePasskey(options);
      await authenticateVerify(assertion);
      onDone();
    } catch (err) {
      setPasskeyError(kindFrom(err, 'passkey'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title={strings.auth.title}>
      <form className="auth__form" onSubmit={(e) => void submit(e)} noValidate>
        <TextField
          label={strings.auth.login.passwordLabel}
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <ErrorLine kind={error} />
        <Button variant="primary" type="submit" disabled={!password || busy}>
          {busy ? strings.auth.login.submitting : strings.auth.login.submit}
        </Button>
        {hasPasskey ? (
          <Button variant="secondary" disabled={busy} onClick={() => void enterWithPasskey()}>
            {strings.auth.login.passkey}
          </Button>
        ) : null}
        <ErrorLine kind={passkeyError} />
      </form>
    </AuthShell>
  );
}
