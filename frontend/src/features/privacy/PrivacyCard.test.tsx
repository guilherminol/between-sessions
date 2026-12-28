import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as privacyApi from '@/features/privacy/api';
import type { DataSummary } from '@/features/privacy/api';
import type { ShareRow } from '@/features/share/api';
import * as shareApi from '@/features/share/api';
import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import { PrivacyCard, type PrivacyCardProps } from './PrivacyCard';

const s = strings.privacy;

/** An instant on the device's local clock, so the formatted line reads the same in every TZ. */
const localIso = (day: number, hour: number, minute: number): string =>
  new Date(2026, 11, day, hour, minute).toISOString();

/** `GET /api/data`: two kept audios → the plural audio notice. */
const SUMMARY: DataSummary = {
  notes: 12,
  audio_files: 2,
  tags: 7,
  sessions: 3,
  commitments: 4,
  active_links: 2,
};

/** `GET /api/shares` rows (plan 05-01): `url` is null, newest first. */
const HOURS24: ShareRow = {
  id: 9,
  label: 'Pauta de 26 de dez.',
  mode: 'hours24',
  created_at: localIso(24, 22, 41),
  expires_at: localIso(25, 22, 41),
  used_at: null,
  revoked_at: null,
  note_count: 3,
  url: null,
};
const SINGLE: ShareRow = {
  id: 8,
  label: 'Pauta de 19 de dez.',
  mode: 'single_use',
  created_at: localIso(19, 9, 5),
  expires_at: null,
  used_at: null,
  revoked_at: null,
  note_count: 2,
  url: null,
};
const ROWS: ShareRow[] = [HOURS24, SINGLE];

beforeEach(() => {
  vi.spyOn(privacyApi, 'getDataSummary').mockResolvedValue(SUMMARY);
  vi.spyOn(privacyApi, 'downloadExport').mockResolvedValue(undefined);
  vi.spyOn(shareApi, 'listShares').mockResolvedValue(ROWS);
  vi.spyOn(shareApi, 'revokeShare').mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

type Doors = Pick<PrivacyCardProps, 'onOpenTransparency' | 'onOpenErase'> & {
  onCloseErase: () => void;
};

function renderCard(props: Partial<PrivacyCardProps> = {}) {
  const doors: Doors = { onOpenTransparency: vi.fn(), onOpenErase: vi.fn(), onCloseErase: vi.fn() };
  const view = render(<PrivacyCard {...doors} {...props} />);
  return { ...view, ...doors };
}

async function card(): Promise<HTMLElement> {
  const heading = await screen.findByRole('heading', { level: 3, name: s.title });
  const section = heading.closest('section');
  if (!(section instanceof HTMLElement)) throw new Error('no card section');
  return section;
}

function block(title: string): HTMLElement {
  const region = screen.getByRole('region', { name: title });
  if (!(region instanceof HTMLElement)) throw new Error(`no block ${title}`);
  return region;
}

function labels(links: HTMLElement): Array<string | null> {
  return Array.from(links.querySelectorAll('.priv__link-label')).map((label) => label.textContent);
}

/** The first match, or the test fails here (an index alone reads as maybe-undefined under noUncheckedIndexedAccess). */
function first(items: HTMLElement[]): HTMLElement {
  const item = items[0];
  if (item === undefined) throw new Error('expected at least one item');
  return item;
}

async function openConfirm(
  user: ReturnType<typeof userEvent.setup>,
): Promise<{ links: HTMLElement; confirm: HTMLElement }> {
  renderCard();
  const links = await screen.findByRole('region', { name: s.linksTitle });
  await user.click(first(within(links).getAllByRole('button', { name: s.revoke })));
  const confirm = await screen.findByRole('alertdialog', { name: s.revokeTitle });
  return { links, confirm };
}

describe('PrivacyCard', () => {
  it('is one card with the four named blocks in order: links, export, transparency, erase', async () => {
    renderCard();
    const section = await card();
    expect(section).toHaveClass('panel', 'priv-card');
    const titles = within(section)
      .getAllByRole('heading', { level: 4 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual([s.linksTitle, s.exportTitle, s.transparencyTitle, s.eraseTitle]);
    for (const title of titles) {
      expect(block(title as string).closest('.priv__block')).toHaveAttribute('aria-labelledby');
      expect(within(block(title as string)).getByRole('heading', { level: 4 })).toHaveClass(
        'section-label',
      );
    }
  });

  it('loads the summary and the links, and renders each active link with its label, its validity and a separated Revogar', async () => {
    renderCard();
    const links = await screen.findByRole('region', { name: s.linksTitle });
    expect(privacyApi.getDataSummary).toHaveBeenCalledTimes(1);
    expect(shareApi.listShares).toHaveBeenCalledTimes(1);
    expect(labels(links)).toEqual(['Pauta de 26 de dez.', 'Pauta de 19 de dez.']);
    const first = within(links).getByText('Pauta de 26 de dez.');
    expect(first).toHaveClass('priv__link-label');
    expect(first.closest('.priv__link')).toHaveTextContent('Expira em 25 de dez. 22:41');
    // a 24 h link stores no read count: nothing about leitura is shown for it
    expect(first.closest('.priv__link')).not.toHaveTextContent('leitura');
    const second = within(links).getByText('Pauta de 19 de dez.');
    expect(second.closest('.priv__link')).toHaveTextContent(s.linkModeSingle);
    const revokeButtons = within(links).getAllByRole('button', { name: s.revoke });
    expect(revokeButtons).toHaveLength(2);
    for (const button of revokeButtons) expect(button).toHaveClass('priv__danger');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('a single-use link already opened reads 1 leitura · aberto em {date}', async () => {
    vi.mocked(shareApi.listShares).mockResolvedValue([{ ...SINGLE, used_at: localIso(20, 8, 30) }]);
    renderCard();
    const links = await screen.findByRole('region', { name: s.linksTitle });
    expect(links).toHaveTextContent(interpolate(s.linkModeSingleOpen, { date: '20 de dez.' }));
  });

  it('shows the empty state naming where to create a link', async () => {
    vi.mocked(shareApi.listShares).mockResolvedValue([]);
    renderCard();
    const links = await screen.findByRole('region', { name: s.linksTitle });
    const empty = await within(links).findByRole('status');
    expect(empty).toHaveTextContent(s.linksEmpty);
    expect(within(links).queryByRole('button', { name: s.revoke })).toBeNull();
  });

  it('Revogar opens the inline alertdialog (Revogar este link?) with Cancelar focused, and nothing is revoked yet', async () => {
    const user = userEvent.setup();
    const { confirm, links } = await openConfirm(user);
    expect(confirm).toHaveAccessibleDescription(s.revokeBody);
    expect(confirm).toHaveTextContent(s.revokeBody);
    expect(confirm).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).toBe(
      within(confirm).getByRole('button', { name: strings.common.cancel }),
    );
    expect(within(confirm).getByRole('button', { name: s.revokeConfirm })).toHaveClass(
      'btn--danger',
    );
    expect(shareApi.revokeShare).not.toHaveBeenCalled();
    expect(within(links).getByText('Pauta de 26 de dez.')).toBeInTheDocument();
    // the other row keeps its own quiet revoke (one quiet action left; the danger `Revogar` is the confirm's)
    expect(within(links).getAllByRole('button', { name: s.revoke })).toHaveLength(2);
    expect(links.querySelectorAll('.priv__danger')).toHaveLength(1);
  });

  it('Cancelar and Escape keep the link and return focus to its Revogar', async () => {
    const user = userEvent.setup();
    const { confirm } = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: strings.common.cancel }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(shareApi.revokeShare).not.toHaveBeenCalled();
    const revoke = first(screen.getAllByRole('button', { name: s.revoke }));
    expect(document.activeElement).toBe(revoke);
    await user.click(revoke);
    await screen.findByRole('alertdialog');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(shareApi.revokeShare).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(first(screen.getAllByRole('button', { name: s.revoke })));
    expect(screen.getByRole('region', { name: s.linksTitle })).toHaveTextContent(
      'Pauta de 26 de dez.',
    );
  });

  it('confirming calls revokeShare(id); the row moves below with the Revogado badge and the revoke date of the server', async () => {
    const user = userEvent.setup();
    const revoked: ShareRow = { ...HOURS24, revoked_at: localIso(26, 12, 0) };
    vi.mocked(shareApi.listShares).mockResolvedValueOnce(ROWS).mockResolvedValue([SINGLE, revoked]);
    const { confirm } = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: s.revokeConfirm }));
    await waitFor(() => expect(shareApi.revokeShare).toHaveBeenCalledWith(9));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(shareApi.listShares).toHaveBeenCalledTimes(2);
    const links = screen.getByRole('region', { name: s.linksTitle });
    expect(labels(links)).toEqual(['Pauta de 19 de dez.', 'Pauta de 26 de dez.']);
    const revokedRow = within(links).getByText(s.revokedBadge).closest('.priv__link');
    expect(revokedRow).toHaveTextContent('Pauta de 26 de dez.');
    expect(revokedRow).toHaveTextContent(interpolate(s.revokedOn, { date: '26 de dez.' }));
    expect(revokedRow).not.toHaveTextContent('Expira em');
    expect(within(revokedRow as HTMLElement).queryByRole('button')).toBeNull();
    expect(within(links).getAllByRole('button', { name: s.revoke })).toHaveLength(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('marks the link revoked at once: a refresh that fails never brings it back as active', async () => {
    const user = userEvent.setup();
    vi.mocked(shareApi.listShares)
      .mockResolvedValueOnce(ROWS)
      .mockRejectedValue(new ApiError(0, 'network error'));
    const { confirm } = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: s.revokeConfirm }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    const links = screen.getByRole('region', { name: s.linksTitle });
    expect(links).toHaveTextContent(s.revokedBadge);
    expect(links).toHaveTextContent(
      interpolate(s.revokedOn, {
        date: new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' }).format(
          new Date(),
        ),
      }),
    );
    expect(labels(links)).toEqual(['Pauta de 19 de dez.', 'Pauta de 26 de dez.']);
    // the revoke itself succeeded: no error is raised for the refresh
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a failed revoke keeps the confirm open with status.revokeError, the link active and Cancelar working', async () => {
    const user = userEvent.setup();
    vi.mocked(shareApi.revokeShare).mockRejectedValueOnce(new ApiError(0, 'network error'));
    const { confirm } = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: s.revokeConfirm }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent(s.status.revokeError);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(shareApi.listShares).toHaveBeenCalledTimes(1);
    const cancel = within(confirm).getByRole('button', { name: strings.common.cancel });
    expect(cancel).toBeEnabled();
    await user.click(cancel);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(labels(screen.getByRole('region', { name: s.linksTitle }))).toEqual([
      'Pauta de 26 de dez.',
      'Pauta de 19 de dez.',
    ]);
  });

  it('waits while the revoke is in flight: aria-busy, both buttons disabled, Escape ignored', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    vi.mocked(shareApi.revokeShare).mockImplementationOnce(
      () =>
        new Promise<void>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    const { confirm } = await openConfirm(user);
    await user.click(within(confirm).getByRole('button', { name: s.revokeConfirm }));
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    expect(within(confirm).getByRole('button', { name: s.revokeConfirm })).toBeDisabled();
    expect(within(confirm).getByRole('button', { name: strings.common.cancel })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await act(async () => {
      release();
    });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('Exportar dados carries the hint and two separate buttons over downloadExport', async () => {
    const user = userEvent.setup();
    renderCard();
    const exportBlock = await screen.findByRole('region', { name: s.exportTitle });
    expect(exportBlock).toHaveTextContent(s.exportHint);
    const json = within(exportBlock).getByRole('button', { name: s.exportJson });
    const markdown = within(exportBlock).getByRole('button', { name: s.exportMarkdown });
    expect(json).not.toBe(markdown);
    expect(json).toHaveClass('btn', 'btn--secondary');
    expect(markdown).toHaveClass('btn', 'btn--secondary');
    await user.click(json);
    expect(privacyApi.downloadExport).toHaveBeenCalledTimes(1);
    expect(privacyApi.downloadExport).toHaveBeenCalledWith('json');
    await user.click(markdown);
    expect(privacyApi.downloadExport).toHaveBeenLastCalledWith('markdown');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('one export at a time: aria-busy and both buttons disabled until it resolves; a failure shows status.exportError', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    vi.mocked(privacyApi.downloadExport).mockImplementationOnce(
      () =>
        new Promise<void>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    renderCard();
    const exportBlock = await screen.findByRole('region', { name: s.exportTitle });
    const json = within(exportBlock).getByRole('button', { name: s.exportJson });
    const markdown = within(exportBlock).getByRole('button', { name: s.exportMarkdown });
    await user.click(json);
    expect(json).toHaveAttribute('aria-busy', 'true');
    expect(json).toBeDisabled();
    expect(markdown).toBeDisabled();
    await user.click(markdown);
    expect(privacyApi.downloadExport).toHaveBeenCalledTimes(1);
    await act(async () => {
      release();
    });
    await waitFor(() => expect(json).not.toBeDisabled());
    expect(json).not.toHaveAttribute('aria-busy');
    expect(markdown).toBeEnabled();
    vi.mocked(privacyApi.downloadExport).mockRejectedValueOnce(new ApiError(500, 'boom'));
    await user.click(markdown);
    expect(await within(exportBlock).findByRole('alert')).toHaveTextContent(s.status.exportError);
    expect(markdown).toBeEnabled();
  });

  it('shows the audio notice only when audio exists: 2 → the plural sentence', async () => {
    renderCard();
    const exportBlock = await screen.findByRole('region', { name: s.exportTitle });
    const notice = within(exportBlock).getByRole('status');
    expect(notice).toHaveTextContent(interpolate(s.audioNotice, { n: 2 }));
    expect(notice).toHaveTextContent('Você tem 2 áudios guardados.');
    expect(notice).toHaveClass('priv__notice');
  });

  it('shows the singular audio notice for exactly one audio', async () => {
    vi.mocked(privacyApi.getDataSummary).mockResolvedValue({ ...SUMMARY, audio_files: 1 });
    renderCard();
    const exportBlock = await screen.findByRole('region', { name: s.exportTitle });
    expect(within(exportBlock).getByRole('status')).toHaveTextContent(s.audioNoticeOne);
    expect(exportBlock).toHaveTextContent('Você tem 1 áudio guardado.');
  });

  it('shows no audio notice without kept audio (D-05 boundary)', async () => {
    vi.mocked(privacyApi.getDataSummary).mockResolvedValue({ ...SUMMARY, audio_files: 0 });
    renderCard();
    const exportBlock = await screen.findByRole('region', { name: s.exportTitle });
    expect(within(exportBlock).queryByRole('status')).toBeNull();
    expect(exportBlock).not.toHaveTextContent('áudio');
    expect(exportBlock).not.toHaveTextContent('áudios');
  });

  it('the transparency row-button has aria-expanded / aria-controls and opens the drawer; Apagar todos os meus dados opens the dialog', async () => {
    const user = userEvent.setup();
    const first = renderCard({ transparencyId: 'privacy-drawer' });
    const transparency = await screen.findByRole('region', { name: s.transparencyTitle });
    expect(transparency).toHaveTextContent(s.transparencyHint);
    const row = within(transparency).getByRole('button', { name: s.openTransparency });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(row).toHaveAttribute('aria-controls', 'privacy-drawer');
    expect(row).toHaveTextContent('›');
    expect(row).toHaveClass('priv__link-row');
    await user.click(row);
    expect(first.onOpenTransparency).toHaveBeenCalledTimes(1);
    expect(first.onOpenErase).not.toHaveBeenCalled();

    const erase = block(s.eraseTitle);
    expect(erase).toHaveTextContent(s.eraseHint);
    const eraseButton = within(erase).getByRole('button', { name: s.eraseOpen });
    expect(eraseButton).toHaveClass('priv__danger');
    await user.click(eraseButton);
    expect(first.onOpenErase).toHaveBeenCalledTimes(1);

    first.unmount();
    renderCard({ transparencyOpen: true, transparencyId: 'privacy-drawer' });
    const open = await within(
      await screen.findByRole('region', { name: s.transparencyTitle }),
    ).findByRole('button', { name: s.openTransparency });
    expect(open).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows Carregando… while the data loads, with no action yet', async () => {
    let release!: (summary: DataSummary) => void;
    vi.mocked(privacyApi.getDataSummary).mockImplementationOnce(
      () =>
        new Promise<DataSummary>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    renderCard();
    const section = await card();
    expect(within(section).getByRole('status')).toHaveTextContent(strings.common.loading);
    expect(within(section).queryByRole('button')).toBeNull();
    await act(async () => {
      release(SUMMARY);
    });
    expect(await screen.findByRole('button', { name: s.exportJson })).toBeInTheDocument();
  });

  it('eraseOpen swaps the Apagar todos os meus dados door for the erase dialog inside the Apagar tudo block; Cancelar calls onCloseErase and focus returns to the door', async () => {
    const user = userEvent.setup();
    const view = renderCard({ eraseOpen: true });
    const dialog = await screen.findByRole('alertdialog', { name: s.eraseDialogTitle });
    const erase = dialog.closest('.priv__block');
    expect(erase).toHaveAttribute('aria-labelledby');
    expect(within(erase as HTMLElement).getByRole('heading', { level: 4 })).toHaveTextContent(
      s.eraseTitle,
    );
    expect(dialog).toHaveTextContent('Agora: 12 notas, 2 áudios, 2 links ativos.');
    expect(within(erase as HTMLElement).getByText(s.eraseHint)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.eraseOpen })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: strings.common.cancel }));
    expect(view.onCloseErase).toHaveBeenCalledTimes(1);
    view.unmount();

    const closed = renderCard({ eraseOpen: false });
    const door = await screen.findByRole('button', { name: s.eraseOpen });
    await user.click(door);
    expect(closed.onOpenErase).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    closed.unmount();

    // the door comes back after the dialog closes, and takes the focus back
    const { rerender } = renderCard({ eraseOpen: true });
    await screen.findByRole('alertdialog', { name: s.eraseDialogTitle });
    rerender(
      <PrivacyCard
        onOpenTransparency={vi.fn()}
        onOpenErase={vi.fn()}
        onCloseErase={vi.fn()}
        eraseOpen={false}
      />,
    );
    const back = screen.getByRole('button', { name: s.eraseOpen });
    expect(document.activeElement).toBe(back);
  });

  it('a failed load shows status.loadError with Tentar de novo, which loads everything again', async () => {
    const user = userEvent.setup();
    vi.mocked(privacyApi.getDataSummary).mockRejectedValueOnce(new ApiError(0, 'network error'));
    renderCard();
    const section = await card();
    const alert = await within(section).findByRole('alert');
    expect(alert).toHaveTextContent(s.status.loadError);
    expect(within(section).queryByRole('button', { name: s.eraseOpen })).toBeNull();
    await user.click(within(alert).getByRole('button', { name: strings.common.retry }));
    expect(await screen.findByRole('region', { name: s.linksTitle })).toHaveTextContent(
      'Pauta de 26 de dez.',
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(privacyApi.getDataSummary).toHaveBeenCalledTimes(2);
    expect(shareApi.listShares).toHaveBeenCalledTimes(2);
  });
});

describe('privacy.css · Privacidade e dados card', () => {
  // Read inside each test: a missing stylesheet must fail that test, not the whole file at collection
  const css = (): string =>
    readFileSync(resolve(process.cwd(), 'src/features/privacy/privacy.css'), 'utf8');

  it('uses design tokens only', () => {
    expect(css()).not.toMatch(/#[0-9A-Fa-f]{3,6}\b|rgba?\(/);
  });

  it('draws the audio notice as a subtle block with a warning left border (UI spec §Color)', () => {
    expect(css()).toMatch(
      /\.priv__notice\s*\{[^}]*border-left:\s*3px solid var\(--color-warning\)[^}]*background:\s*var\(--color-surface-subtle\)/s,
    );
  });

  it('keeps every quiet action and the row button a 44 px target; the danger text actions use the danger colour', () => {
    expect(css()).toMatch(/\.priv__danger\s*\{[^}]*min-height:\s*44px/s);
    expect(css()).toMatch(/\.priv__danger\s*\{[^}]*color:\s*var\(--color-danger\)/s);
    expect(css()).toMatch(/\.priv__link-row\s*\{[^}]*min-height:\s*44px/s);
  });
});

describe('settings.css · the placeholder rule', () => {
  const css = (): string =>
    readFileSync(resolve(process.cwd(), 'src/features/settings/settings.css'), 'utf8');

  it('no longer carries the placeholder .settings .sess-header rule; the shared ai-card rules stay as they are', () => {
    expect(css()).not.toMatch(/\.settings \.sess-header/);
    for (const rule of [
      '.ai-card__row',
      '.ai-card__badge',
      '.ai-card__badge--local',
      '.ai-card__confirm',
      '.ai-card__confirm-row',
      '.ai-card__error',
    ]) {
      expect(css()).toContain(`${rule} {`);
    }
  });
});
