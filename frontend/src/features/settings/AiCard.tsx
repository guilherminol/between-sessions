import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { providerBadge, providerName } from '@/features/ai/api';
import { useAiConsent } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

/** `Intl` does the pt-BR work: "24 de dez." as in Sketch 008. */
const SHORT_DATE = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });

/** "Autorizado em …" / "Revogado em …" / "Ainda não autorizado" from the consent record. */
function consentLine(
  consent: { given: boolean; at: string | null },
  revokedAt: string | null,
): string {
  const s = strings.ai.settings;
  if (consent.given && consent.at) {
    return interpolate(s.consentGiven, { date: SHORT_DATE.format(new Date(consent.at)) });
  }
  if (revokedAt) {
    return interpolate(s.consentRevoked, { date: SHORT_DATE.format(new Date(revokedAt)) });
  }
  return s.consentNone;
}

/** Transcription provider names are the voice screen's (`strings.voice.provider`); a code is shown as is. */
function sttName(code: string): string {
  return (strings.voice.provider as Readonly<Record<string, string>>)[code] ?? code;
}

interface RowProps {
  label: string;
  value: string;
  /** Badge under the name; `local` picks the primary palette (UI spec §Color). */
  badge?: string;
  local?: boolean;
}

/** A transparency row: muted label on the left, the value (and its badge) on the right. */
function Row({ label, value, badge, local = false }: RowProps) {
  return (
    <div className="ai-card__row">
      <span className="ai-card__label">{label}</span>
      <span className="ai-card__value">
        <span className="ai-card__name">{value}</span>
        {badge ? (
          <span className={local ? 'ai-card__badge ai-card__badge--local' : 'ai-card__badge'}>
            {badge}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/**
 * C2 · Ajustes › IA (Sketch 008, D-06, PRV-04): which AI and transcription providers are active,
 * external or local, whether consent was given, and the one confirmed tap that revokes it.
 * Revoked, the card offers `Autorizar a IA`, which opens the ConsentGate mounted on the page.
 */
export function AiCard() {
  const { status, given, revokedAt, ensure, revoke, refresh } = useAiConsent();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const titleId = useId();
  const confirmTitleId = useId();
  const confirmBodyId = useId();
  const confirmErrorId = useId();
  const actionsRef = useRef<HTMLDivElement>(null);
  /** Whether the confirm was open on the previous run (focus returns only when it closes). */
  const confirmWasOpen = useRef(false);

  useEffect(() => {
    let active = true;
    void refresh().then((ok) => {
      if (active && !ok) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [refresh, attempt]);

  // Focus lands on the safe action (Cancelar) when the confirm opens; when it closes, on the
  // action the card shows next (Revogar consentimento again, or Autorizar a IA after a revoke).
  useEffect(() => {
    if (confirm) {
      confirmWasOpen.current = true;
      actionsRef.current?.querySelector<HTMLButtonElement>('.ai-card__cancel')?.focus();
      return;
    }
    if (!confirmWasOpen.current) return;
    confirmWasOpen.current = false;
    actionsRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, [confirm]);

  const cancel = () => {
    if (busy) return;
    setRevokeFailed(false);
    setConfirm(false);
  };

  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || busy) return;
    event.preventDefault();
    cancel();
  };

  const confirmRevoke = async () => {
    setBusy(true);
    setRevokeFailed(false);
    const ok = await revoke();
    setBusy(false);
    if (!ok) {
      setRevokeFailed(true);
      return;
    }
    setConfirm(false);
  };

  const s = strings.ai.settings;

  let body;
  if (status === null) {
    body = failed ? (
      <p className="panel__error" role="alert">
        {strings.ai.status.error}{' '}
        <button
          type="button"
          className="ai-card__retry"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          {strings.common.retry}
        </button>
      </p>
    ) : (
      <p className="panel__muted" role="status">
        {strings.common.loading}
      </p>
    );
  } else {
    body = (
      <>
        <div className="panel__block">
          <Row
            label={s.providerLabel}
            value={providerName(status.provider)}
            badge={providerBadge(status.provider, status)}
            local={status.local}
          />
          <Row
            label={s.sttLabel}
            value={sttName(status.stt.provider)}
            // The status carries no ZDR flag for transcription: the badge never claims it
            badge={providerBadge(status.stt.provider, { local: status.stt.local, zdr: false })}
            local={status.stt.local}
          />
          <Row
            label={s.consentLabel}
            // The store's `given` flips at once on a revoke; the status follows on refresh
            value={consentLine({ given: given === true, at: status.consent.at }, revokedAt)}
          />
        </div>
        <p className="panel__hint">{s.hint}</p>
        {given ? (
          confirm ? (
            <div
              className="ai-card__confirm"
              role="alertdialog"
              aria-labelledby={confirmTitleId}
              aria-describedby={revokeFailed ? `${confirmBodyId} ${confirmErrorId}` : confirmBodyId}
              aria-busy={busy || undefined}
              onKeyDown={onConfirmKey}
              ref={actionsRef}
            >
              <p className="ai-card__confirm-title" id={confirmTitleId}>
                {s.revokeTitle}
              </p>
              <p className="ai-card__confirm-body" id={confirmBodyId}>
                {s.revokeBody}
              </p>
              {revokeFailed ? (
                <p className="ai-card__error" id={confirmErrorId} role="alert">
                  {strings.ai.status.error}
                </p>
              ) : null}
              <div className="ai-card__confirm-row">
                <Button
                  variant="secondary"
                  className="ai-card__cancel"
                  onClick={cancel}
                  disabled={busy}
                >
                  {strings.common.cancel}
                </Button>
                <Button variant="danger" onClick={() => void confirmRevoke()} disabled={busy}>
                  {s.revokeConfirm}
                </Button>
              </div>
            </div>
          ) : (
            <div className="panel__actions" ref={actionsRef}>
              <button type="button" className="ai-card__revoke" onClick={() => setConfirm(true)}>
                {s.revoke}
              </button>
            </div>
          )
        ) : (
          <div className="panel__actions" ref={actionsRef}>
            <Button variant="primary" onClick={() => void ensure()}>
              {s.authorize}
            </Button>
          </div>
        )}
      </>
    );
  }

  return (
    <section className="panel ai-card" aria-labelledby={titleId}>
      <h3 className="panel__heading" id={titleId}>
        {s.title}
      </h3>
      {body}
    </section>
  );
}
