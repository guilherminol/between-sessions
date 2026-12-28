/**
 * The link box of step 2 (Sketch 009, C7 / C8): the active temporary link with one-tap copy, and
 * the revoke on its own row behind a dashed divider — never next to `Copiar` (T-05-17).
 *
 * The region is named `Link temporário`: the head, the expiry line (`expira em …` for a 24 h link,
 * `expira após 1 leitura` for a single-use one; a 24 h link stores no read count), the url in
 * `<code>` (selectable, truncated) and `Copiar`, which reads `✓ Copiado` while `copied` is on and
 * the status line reads `✓ Link copiado! Cole no WhatsApp ou no e-mail.`. A copy that did not
 * happen says so calmly (`status.copyError`). The copied flag is owned by step 2 (`SharePreview`),
 * which shares one transient timer with `Só texto` and drops it when the mode changes.
 *
 * `Revogar link` opens an inline `alertdialog` (`Cancelar` focused first, Escape = Cancelar, focus
 * back on the quiet button); only its confirm calls `revokeShare`. A failed revoke keeps the box
 * with `status.revokeError`; a successful one reports `onRevoked` — the owner forgets the link and
 * shows the revoked state. The url lives in memory for this sheet session only (D-04).
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

import { Button } from '@/components/ui/Button';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { type ShareCreated, revokeShare } from './api';
import { copyToClipboard } from './shareText';

const copy = strings.share;

/** `Intl` does the pt-BR work: "27 de dez." and "22:41" as in Sketch 009. */
const SHORT_DATE = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const TIME = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "27 de dez. 22:41" on the device clock: when the link stops working. */
function formatExpiry(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : `${SHORT_DATE.format(date)} ${TIME.format(date)}`;
}

export interface ShareLinkBoxProps {
  created: ShareCreated;
  /** The revoke answered: the owner forgets the link (and shows the revoked state). */
  onRevoked: () => void;
  /** The url was copied: `✓ Copiado` and the `✓ Link copiado!` line stay on while this is true. */
  copied: boolean;
  /** `Copiar` copied the url; the owner starts the 2.2 s confirmation. */
  onCopied: () => void;
}

export function ShareLinkBox({ created, onRevoked, copied, onCopied }: ShareLinkBoxProps) {
  const [copyFailed, setCopyFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const titleId = useId();
  const bodyId = useId();
  const errorId = useId();
  const confirmRef = useRef<HTMLDivElement>(null);
  const revokeRef = useRef<HTMLButtonElement>(null);
  /** Whether the confirm was open on the previous run (focus returns only when it closes). */
  const confirmWasOpen = useRef(false);

  // Focus lands on the safe action (Cancelar) when the confirm opens; when it closes, on
  // `Revogar link` again (after a revoke the owner focuses the next action it shows).
  useEffect(() => {
    if (confirming) {
      confirmWasOpen.current = true;
      confirmRef.current?.querySelector<HTMLButtonElement>('.linkbox__cancel')?.focus();
      return;
    }
    if (!confirmWasOpen.current) return;
    confirmWasOpen.current = false;
    revokeRef.current?.focus();
  }, [confirming]);

  const copyLink = async () => {
    setCopyFailed(false);
    if (await copyToClipboard(created.url)) onCopied();
    else setCopyFailed(true);
  };

  const cancel = () => {
    if (revoking) return;
    setRevokeFailed(false);
    setConfirming(false);
  };

  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || revoking) return;
    event.preventDefault();
    cancel();
  };

  const confirmRevoke = async () => {
    if (revoking) return;
    setRevoking(true);
    setRevokeFailed(false);
    try {
      await revokeShare(created.id);
    } catch {
      setRevoking(false);
      setRevokeFailed(true);
      return;
    }
    setRevoking(false);
    onRevoked();
  };

  const expiry =
    created.mode === 'hours24' && created.expires_at
      ? interpolate(copy.expiresAt, { date: formatExpiry(created.expires_at) })
      : copy.expiresAfterRead;

  return (
    <>
      <section className="linkbox" role="region" aria-label={copy.linkRegion}>
        <div className="linkbox__head">
          <strong className="linkbox__title">{copy.linkActive}</strong>
          <span className="linkbox__expiry">{expiry}</span>
        </div>
        <div className="linkbox__row">
          <code className="linkbox__url">{created.url}</code>
          <Button
            variant="primary"
            className={copied ? 'linkbox__copy is-copied' : 'linkbox__copy'}
            onClick={() => void copyLink()}
          >
            {copied ? copy.copied : copy.copy}
          </Button>
        </div>
        <p className="linkbox__meta" role="status">
          {copied ? copy.linkCopied : copy.linkMeta}
        </p>
        {copyFailed ? (
          <p className="linkbox__error" role="alert">
            {copy.status.copyError}
          </p>
        ) : null}
      </section>

      <div className="sh__revoke-row">
        {confirming ? (
          <div
            className="ns-confirm"
            role="alertdialog"
            aria-labelledby={titleId}
            aria-describedby={revokeFailed ? `${bodyId} ${errorId}` : bodyId}
            aria-busy={revoking || undefined}
            onKeyDown={onConfirmKey}
            ref={confirmRef}
          >
            <p className="ns-confirm__title" id={titleId}>
              {copy.revokeTitle}
            </p>
            <p className="ns-confirm__body" id={bodyId}>
              {copy.revokeBody}
            </p>
            {revokeFailed ? (
              <p className="linkbox__error" id={errorId} role="alert">
                {copy.status.revokeError}
              </p>
            ) : null}
            <div className="ns-confirm__row">
              <Button
                variant="secondary"
                className="linkbox__cancel"
                onClick={cancel}
                disabled={revoking}
              >
                {strings.common.cancel}
              </Button>
              <Button variant="danger" onClick={() => void confirmRevoke()} disabled={revoking}>
                {copy.revokeConfirm}
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="ns__text-btn ns__text-btn--danger"
            onClick={() => setConfirming(true)}
            ref={revokeRef}
          >
            {copy.revoke}
          </button>
        )}
      </div>
    </>
  );
}
