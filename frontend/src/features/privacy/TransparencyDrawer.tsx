/**
 * C12 · Quem processa seus dados (Sketch 009, D-07, PRV-04): a Sketch 002 A bottom sheet over
 * Ajustes listing the three real processors of the instance — storage (always on the server),
 * the active transcription and the active AI — read from the consent store's `GET /api/ai/status`
 * (R-12: no new endpoint). Each row says what stays / leaves, the retention and the official terms
 * link by provider code; a local provider links nothing.
 *
 * The provider names and badges are the IA card's (`providerName`, `providerBadge`), and the
 * transcription model is `status.stt.model` — the server-reported contract of plans 05-02 / 05-03 —
 * never a client literal, because the STT model is server-configurable.
 */
import { useEffect, useState, type ReactNode } from 'react';

import { providerBadge, providerName } from '@/features/ai/api';
import { useAiConsent } from '@/features/ai/useAiConsent';
import { strings } from '@/i18n';
import { interpolate } from '@/lib/format';

import { DrawerShell } from '../notes/DrawerShell';
import '../voice/ui/voice.css';
import '../notes/notes.css';
import './privacy.css';

const processors = strings.privacy.processors;
const badges = strings.ai.settings;

/**
 * The retention line of an external processor. `status.zdr` is the instance's flag for its external
 * processing (`AI_PROVIDER_ZDR`): the status contract carries no separate ZDR flag for transcription
 * (plan 05-02), so the drawer reads the one flag for both external rows, as Sketch 009 does. An
 * external provider without the flag gets no retention sentence — the drawer never claims what it
 * does not know.
 */
function retentionOf(local: boolean, zdr: boolean): string | null {
  if (local) return processors.retentionLocal;
  return zdr ? processors.retentionZdr : null;
}

/** The official terms link by provider code; a local provider (or an unknown code) links nothing. */
function termsOf(code: string, local: boolean): { label: string; href: string } | null {
  if (local || !(code in strings.privacy.terms)) return null;
  return {
    label: interpolate(processors.privacyLink, { provider: providerName(code) }),
    href: strings.privacy.terms[code as keyof typeof strings.privacy.terms],
  };
}

interface ProcessorRowProps {
  name: string;
  badge: string;
  /** The processor runs on the server: the badge takes the primary palette and nothing is linked. */
  local?: boolean;
  body: string;
  retention: string | null;
  link: { label: string; href: string } | null;
}

/** One processor: serif name + badge, what stays / leaves, the retention, the terms link. */
function ProcessorRow({ name, badge, local = false, body, retention, link }: ProcessorRowProps) {
  return (
    <li className="proc__item">
      <div className="proc__head">
        <b className="proc__name">{name}</b>
        <span className={local ? 'proc__badge proc__badge--local' : 'proc__badge'}>{badge}</span>
      </div>
      <p className="proc__body">{body}</p>
      {retention ? <p className="proc__meta">{retention}</p> : null}
      {link ? (
        <a className="proc__link" href={link.href} target="_blank" rel="noopener noreferrer">
          {link.label}
        </a>
      ) : local ? (
        <p className="proc__meta">{processors.localNoLink}</p>
      ) : null}
    </li>
  );
}

export interface TransparencyDrawerProps {
  onClose: () => void;
  /** DOM id of the drawer container, so the card's row button can point at it (`aria-controls`). */
  id?: string;
}

export function TransparencyDrawer({ onClose, id }: TransparencyDrawerProps) {
  const { status, refresh } = useAiConsent();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // The status is shared with the IA card (one store); it is fetched here only while unknown.
  useEffect(() => {
    if (status !== null) return;
    let active = true;
    void refresh().then((ok) => {
      if (active && !ok) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [status, refresh, attempt]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  let body: ReactNode;
  if (status === null) {
    body = failed ? (
      <p className="proc__error" role="alert">
        {strings.ai.status.error}{' '}
        <button type="button" className="ai-card__retry" onClick={retry}>
          {strings.common.retry}
        </button>
      </p>
    ) : (
      <p className="proc__meta" role="status">
        {strings.common.loading}
      </p>
    );
  } else {
    const sttBody = interpolate(processors.sttBody, {
      provider: providerName(status.stt.provider),
      model: status.stt.model,
    });
    const aiBody = interpolate(processors.aiBody, {
      provider: providerName(status.provider),
      model: status.model,
    });
    body = (
      <>
        <ol className="proc" aria-label={strings.privacy.transparencyTitle}>
          <ProcessorRow
            name={processors.storage}
            badge={badges.badgeLocal}
            local
            body={processors.storageBody}
            retention={processors.storageRetention}
            link={null}
          />
          <ProcessorRow
            name={processors.stt}
            badge={providerBadge(status.stt.provider, { local: status.stt.local, zdr: status.zdr })}
            local={status.stt.local}
            body={sttBody}
            retention={retentionOf(status.stt.local, status.zdr)}
            link={termsOf(status.stt.provider, status.stt.local)}
          />
          <ProcessorRow
            name={processors.ai}
            badge={providerBadge(status.provider, status)}
            local={status.local}
            body={aiBody}
            retention={retentionOf(status.local, status.zdr)}
            link={termsOf(status.provider, status.local)}
          />
        </ol>
        <p className="proc__hint">{processors.drawerHint}</p>
      </>
    );
  }

  return (
    <div id={id} className="proc-root">
      <DrawerShell
        title={strings.privacy.openTransparency}
        onClose={onClose}
        className="proc-drawer"
      >
        {body}
      </DrawerShell>
    </div>
  );
}
