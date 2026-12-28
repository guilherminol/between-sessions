/**
 * C11 · Ajustes › Privacidade e dados (Sketch 009, D-05…D-07, SHR-04, PRV-01, PRV-04): one card
 * with four blocks — the active shared links with the confirmed revoke, the two exports and the
 * conditional audio notice, the transparency row that opens the drawer, and the door to Apagar tudo.
 *
 * The page owns the drawer and the erase dialog: the card only asks for them (`onOpenTransparency`,
 * `onOpenErase`) and reads `transparencyOpen` for `aria-expanded`. The row, badge and inline-confirm
 * styles are the shared `.ai-card__*` rules of `settings.css`, reused as they are (the IA card
 * right below keeps its own `Revogar consentimento`, D-07).
 *
 * The card loads `GET /api/data` and `GET /api/shares` together. A revoke is asked first (inline
 * `alertdialog`, `Cancelar` focused); its confirm calls `revokeShare`, marks the row revoked at
 * once (the server answered 204) and reloads the list so the server's date and the 7-day prune win —
 * a reload that fails never brings the link back as active. The erase dialog (C13) renders inline
 * in the Apagar tudo block while the page keeps it open.
 */
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { Button } from '@/components/ui/Button';
import {
  downloadExport,
  getDataSummary,
  type DataSummary,
  type ExportKind,
} from '@/features/privacy/api';
import { listShares, revokeShare, type ShareRow } from '@/features/share/api';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { EraseDialog } from './EraseDialog';
import './privacy.css';

const s = strings.privacy;

/** The chevron of the row button lives in a literal, never as JSX text (check:i18n). */
const CHEVRON = '›';

/** `Intl` does the pt-BR work: "26 de dez." and "22:41" as in Sketch 009. */
const SHORT_DATE = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const TIME = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : SHORT_DATE.format(date);
}

/** "25 de dez. 22:41" on the device clock: when a 24 h link stops working. */
function formatExpiry(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : `${SHORT_DATE.format(date)} ${TIME.format(date)}`;
}

/** The validity line under a link's label. A 24 h link stores no read count: it shows its expiry only. */
function validityOf(row: ShareRow): string {
  if (row.revoked_at) return interpolate(s.revokedOn, { date: shortDate(row.revoked_at) });
  if (row.mode === 'hours24') {
    return interpolate(s.linkModeHours24, { date: formatExpiry(row.expires_at ?? '') });
  }
  return row.used_at
    ? interpolate(s.linkModeSingleOpen, { date: shortDate(row.used_at) })
    : s.linkModeSingle;
}

interface ConfirmProps {
  titleId: string;
  bodyId: string;
  errorId: string;
  busy: boolean;
  failed: boolean;
  confirmRef: RefObject<HTMLDivElement | null>;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

/** The inline revoke confirm of one link row: the shared `.ai-card__confirm` alertdialog. */
function RevokeConfirm({
  titleId,
  bodyId,
  errorId,
  busy,
  failed,
  confirmRef,
  onKeyDown,
  onCancel,
  onConfirm,
}: ConfirmProps) {
  return (
    <div
      className="ai-card__confirm"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={failed ? `${bodyId} ${errorId}` : bodyId}
      aria-busy={busy || undefined}
      onKeyDown={onKeyDown}
      ref={confirmRef}
    >
      <p className="ai-card__confirm-title" id={titleId}>
        {s.revokeTitle}
      </p>
      <p className="ai-card__confirm-body" id={bodyId}>
        {s.revokeBody}
      </p>
      {failed ? (
        <p className="ai-card__error" id={errorId} role="alert">
          {s.status.revokeError}
        </p>
      ) : null}
      <div className="ai-card__confirm-row">
        <Button variant="secondary" className="ai-card__cancel" onClick={onCancel} disabled={busy}>
          {strings.common.cancel}
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          {s.revokeConfirm}
        </Button>
      </div>
    </div>
  );
}

interface LinkRowProps {
  row: ShareRow;
  /** This row's confirm is open. */
  confirming: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onAsk: () => void;
  confirm: Omit<ConfirmProps, 'onCancel' | 'onConfirm'>;
}

/** One shared link: serif label, validity line, and the separated quiet `Revogar` (or the badge). */
function LinkRow({ row, confirming, busy, onCancel, onConfirm, onAsk, confirm }: LinkRowProps) {
  const revoked = row.revoked_at !== null;
  return (
    <div className="priv__link" data-link={row.id} tabIndex={-1}>
      <div className="priv__link-text">
        <b className="priv__link-label">{row.label || strings.share.docTitle}</b>
        <small className="priv__link-meta">{validityOf(row)}</small>
      </div>
      {revoked ? (
        <span className="ai-card__badge">{s.revokedBadge}</span>
      ) : confirming ? (
        <RevokeConfirm {...confirm} onCancel={onCancel} onConfirm={onConfirm} />
      ) : (
        <button
          type="button"
          className="priv__danger"
          data-revoke={row.id}
          onClick={onAsk}
          disabled={busy}
        >
          {s.revoke}
        </button>
      )}
    </div>
  );
}

interface BlockProps {
  headingId: string;
  title: string;
  children: ReactNode;
}

/** A named block of the card (`section aria-labelledby`, `h4.section-label` as in Sketch 009). */
function Block({ headingId, title, children }: BlockProps) {
  return (
    <section className="priv__block" aria-labelledby={headingId}>
      <h4 className="section-label" id={headingId}>
        {title}
      </h4>
      {children}
    </section>
  );
}

export interface PrivacyCardProps {
  /** The transparency drawer is open (the page owns it): `aria-expanded` on the row button. */
  transparencyOpen?: boolean;
  /** DOM id of the drawer the row button controls (`aria-controls`). */
  transparencyId?: string;
  onOpenTransparency: () => void;
  /** The page opens the erase dialog; the card renders it inline in its Apagar tudo block. */
  eraseOpen?: boolean;
  onOpenErase: () => void;
  /** `Cancelar` / Escape inside the dialog: the page closes it, nothing was erased. */
  onCloseErase: () => void;
}

export function PrivacyCard({
  transparencyOpen = false,
  transparencyId,
  onOpenTransparency,
  eraseOpen = false,
  onOpenErase,
  onCloseErase,
}: PrivacyCardProps) {
  const [summary, setSummary] = useState<DataSummary | null>(null);
  const [rows, setRows] = useState<ShareRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  const titleId = useId();
  const linksHeadingId = useId();
  const exportHeadingId = useId();
  const transparencyHeadingId = useId();
  const eraseHeadingId = useId();
  const confirmTitleId = useId();
  const confirmBodyId = useId();
  const confirmErrorId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const eraseButtonRef = useRef<HTMLButtonElement>(null);
  /** The row whose confirm was open on the previous run (focus moves only when it closes). */
  const confirmWasOpen = useRef<number | null>(null);
  /** Whether the erase dialog was open on the previous run (focus returns to the door when it closes). */
  const eraseWasOpen = useRef(false);

  useEffect(() => {
    let active = true;
    void Promise.all([getDataSummary(), listShares()])
      .then(([data, links]) => {
        if (!active) return;
        setSummary(data);
        setRows(links);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  // Focus lands on the safe action (Cancelar) when a confirm opens. When it closes, on the row's
  // `Revogar` again — or, after a revoke, on the row itself, now marked `Revogado`.
  useEffect(() => {
    if (confirmingId !== null) {
      confirmWasOpen.current = confirmingId;
      confirmRef.current?.querySelector<HTMLButtonElement>('.ai-card__cancel')?.focus();
      return;
    }
    if (confirmWasOpen.current === null) return;
    const id = confirmWasOpen.current;
    confirmWasOpen.current = null;
    const list = listRef.current;
    const target =
      list?.querySelector<HTMLButtonElement>(`[data-revoke="${id}"]`) ??
      list?.querySelector<HTMLElement>(`[data-link="${id}"]`);
    target?.focus();
  }, [confirmingId]);

  // The erase dialog replaces the door while open, so the door cannot hold the focus the dialog
  // returns: once the dialog closes, the door is back and takes the focus.
  useEffect(() => {
    if (eraseOpen) {
      eraseWasOpen.current = true;
      return;
    }
    if (!eraseWasOpen.current) return;
    eraseWasOpen.current = false;
    eraseButtonRef.current?.focus();
  }, [eraseOpen]);

  const cancel = () => {
    if (revoking) return;
    setRevokeFailed(false);
    setConfirmingId(null);
  };

  const onConfirmKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || revoking) return;
    event.preventDefault();
    cancel();
  };

  const confirmRevoke = async () => {
    if (revoking || confirmingId === null) return;
    const id = confirmingId;
    setRevoking(true);
    setRevokeFailed(false);
    try {
      await revokeShare(id);
    } catch {
      setRevoking(false);
      setRevokeFailed(true);
      return;
    }
    // The server said 204: the link is dead from now on, whatever the reload below answers.
    setRows((known) =>
      known === null
        ? known
        : known.map((row) =>
            row.id === id ? { ...row, revoked_at: new Date().toISOString() } : row,
          ),
    );
    setRevoking(false);
    setConfirmingId(null);
    void listShares()
      .then((links) => setRows(links))
      .catch(() => undefined);
  };

  const exportData = async (kind: ExportKind) => {
    if (exporting !== null) return;
    setExporting(kind);
    setExportFailed(false);
    try {
      await downloadExport(kind);
    } catch {
      setExportFailed(true);
    }
    setExporting(null);
  };

  const retry = () => {
    setLoadFailed(false);
    setAttempt((n) => n + 1);
  };

  let body: ReactNode;
  if (summary === null || rows === null) {
    body = loadFailed ? (
      <p className="panel__error" role="alert">
        {s.status.loadError}{' '}
        <button type="button" className="ai-card__retry" onClick={retry}>
          {strings.common.retry}
        </button>
      </p>
    ) : (
      <p className="panel__muted" role="status">
        {strings.common.loading}
      </p>
    );
  } else {
    const active = rows.filter((row) => row.revoked_at === null);
    const revoked = rows.filter((row) => row.revoked_at !== null);
    const audioNotice =
      summary.audio_files === 1
        ? s.audioNoticeOne
        : interpolate(s.audioNotice, { n: summary.audio_files });
    const confirmProps = {
      titleId: confirmTitleId,
      bodyId: confirmBodyId,
      errorId: confirmErrorId,
      busy: revoking,
      failed: revokeFailed,
      confirmRef,
      onKeyDown: onConfirmKey,
    };
    const rowProps = (row: ShareRow) => ({
      row,
      confirming: confirmingId === row.id,
      busy: revoking,
      confirm: confirmProps,
      onCancel: cancel,
      onConfirm: () => void confirmRevoke(),
      onAsk: () => {
        if (revoking) return;
        setRevokeFailed(false);
        setConfirmingId(row.id);
      },
    });
    body = (
      <div className="priv">
        <Block headingId={linksHeadingId} title={s.linksTitle}>
          <div ref={listRef}>
            {active.length === 0 ? (
              <p className="panel__muted" role="status">
                {s.linksEmpty}
              </p>
            ) : null}
            {active.map((row) => (
              <LinkRow key={row.id} {...rowProps(row)} />
            ))}
            {revoked.map((row) => (
              <LinkRow key={row.id} {...rowProps(row)} />
            ))}
          </div>
        </Block>

        <Block headingId={exportHeadingId} title={s.exportTitle}>
          <p className="panel__hint">{s.exportHint}</p>
          <div className="priv__actions">
            <Button
              variant="secondary"
              onClick={() => void exportData('json')}
              disabled={exporting !== null}
              aria-busy={exporting === 'json' || undefined}
            >
              {s.exportJson}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void exportData('markdown')}
              disabled={exporting !== null}
              aria-busy={exporting === 'markdown' || undefined}
            >
              {s.exportMarkdown}
            </Button>
          </div>
          {summary.audio_files > 0 ? (
            <p className="priv__notice" role="status">
              {audioNotice}
            </p>
          ) : null}
          {exportFailed ? (
            <p className="ai-card__error" role="alert">
              {s.status.exportError}
            </p>
          ) : null}
        </Block>

        <Block headingId={transparencyHeadingId} title={s.transparencyTitle}>
          <p className="panel__hint">{s.transparencyHint}</p>
          <button
            type="button"
            className="priv__link-row"
            onClick={onOpenTransparency}
            aria-expanded={transparencyOpen}
            aria-controls={transparencyId}
          >
            {s.openTransparency}
            <i aria-hidden="true">{CHEVRON}</i>
          </button>
        </Block>

        <Block headingId={eraseHeadingId} title={s.eraseTitle}>
          <p className="panel__hint">{s.eraseHint}</p>
          {eraseOpen ? (
            <EraseDialog summary={summary} onCancel={onCloseErase} />
          ) : (
            <button
              type="button"
              className="priv__danger"
              onClick={onOpenErase}
              ref={eraseButtonRef}
            >
              {s.eraseOpen}
            </button>
          )}
        </Block>
      </div>
    );
  }

  return (
    <section className="panel priv-card" aria-labelledby={titleId}>
      <h3 className="panel__heading" id={titleId}>
        {s.title}
      </h3>
      {body}
    </section>
  );
}
