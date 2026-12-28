import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { deleteDB } from 'idb';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as idbModule from '@/features/inbox/idb';
import { DB_NAME, DRAFT_KEY, closeLocalDB, openLocalDB } from '@/features/inbox/idb';
import * as privacyApi from '@/features/privacy/api';
import type { DataSummary } from '@/features/privacy/api';
import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import { EraseDialog } from './EraseDialog';
import { isEraseWord } from './eraseWord';

const s = strings.privacy;
const STORES = ['draft', 'outbox', 'recordings', 'chunks'] as const;

/** `GET /api/data`: three notes, two kept audios, one active link. */
const SUMMARY: DataSummary = {
  notes: 3,
  audio_files: 2,
  tags: 1,
  sessions: 1,
  commitments: 0,
  active_links: 1,
};
const COUNTS = 'Agora: 3 notas, 2 áudios, 1 links ativos.';

/**
 * jsdom's `location.assign` cannot be spied on (unforgeable), but the window's own `location`
 * descriptor is configurable here: swap the whole object for one with a mock `assign`.
 */
const originalLocation = window.location;
function mockLocation(): ReturnType<typeof vi.fn> {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, assign },
  });
  return assign;
}
function restoreLocation(): void {
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
}

/** One row in each of the four device-local stores (the draft, a queued note, a recording, a chunk). */
async function seedLocalData(): Promise<void> {
  const db = await openLocalDB();
  await db.put('draft', { body: 'rascunho', updatedAt: 1 }, DRAFT_KEY);
  await db.add('outbox', { clientId: 'a', body: 'A', occurredAt: '2026-12-28T10:00:00Z' });
  const recordingId = (await db.add('recordings', {
    clientId: 'r',
    createdAt: 1,
    occurredAt: '2026-12-28T10:00:00Z',
    mimeType: 'audio/webm',
    extension: 'webm',
    state: 'ready',
    durationMs: 1,
    sizeBytes: 1,
    chunkCount: 1,
    lastChunkAt: 1,
  })) as number;
  await db.add('chunks', { recordingId, seq: 0, blob: new Blob(['x']), size: 1 });
}

/** Row counts of the four stores, in STORES order (fake-indexeddb). */
async function localCounts(): Promise<number[]> {
  const db: Awaited<ReturnType<typeof openLocalDB>> = await openLocalDB();
  const tx = db.transaction(STORES, 'readonly');
  const counts = await Promise.all(STORES.map((store) => tx.objectStore(store).count()));
  await tx.done;
  return counts;
}

async function reset(): Promise<void> {
  await closeLocalDB();
  await deleteDB(DB_NAME);
}

beforeEach(async () => {
  await reset();
  vi.spyOn(privacyApi, 'eraseAll').mockResolvedValue(undefined);
  await seedLocalData();
});

afterEach(async () => {
  restoreLocation();
  vi.restoreAllMocks();
  await reset();
});

function dialog(): HTMLElement {
  const found = screen.getByRole('alertdialog', { name: s.eraseDialogTitle });
  if (!(found instanceof HTMLElement)) throw new Error('no erase dialog');
  return found;
}

function field(): HTMLElement {
  const input = screen.getByLabelText(s.eraseFieldLabel);
  if (!(input instanceof HTMLElement)) throw new Error('no erase field');
  return input;
}

describe('EraseDialog', () => {
  it('is an alertdialog named Apagar todos os meus dados? that describes what goes with the counts, what stays and that it cannot be undone', () => {
    render(<EraseDialog summary={SUMMARY} onCancel={vi.fn()} />);
    const alert = dialog();
    expect(alert).toHaveAttribute('aria-modal', 'true');
    // aria-describedby points at the body: what goes, the counts, what stays, no undo
    expect(alert).toHaveAccessibleDescription(
      expect.stringContaining(interpolate(s.eraseCounts, { notes: 3, audio: 2, links: 1 })),
    );
    expect(alert).toHaveAccessibleDescription(expect.stringContaining(s.eraseKeeps));
    expect(alert).toHaveAccessibleDescription(expect.stringContaining(s.eraseNoUndo));
    expect(alert).toHaveTextContent(s.eraseDialogBody);
    expect(alert).toHaveTextContent(interpolate(s.eraseCounts, { notes: 3, audio: 2, links: 1 }));
    expect(alert).toHaveTextContent(COUNTS);
    expect(alert).toHaveTextContent(s.eraseKeeps);
    expect(alert).toHaveTextContent(s.eraseNoUndo);
    const input = field();
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('autocomplete', 'off');
    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(within(alert).getByRole('button', { name: s.eraseConfirm })).toHaveClass('btn--danger');
  });

  it('Cancelar is focused on open; Cancelar and Escape call onCancel and erase nothing', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<EraseDialog summary={SUMMARY} onCancel={onCancel} />);
    expect(document.activeElement).toBe(
      within(dialog()).getByRole('button', { name: strings.common.cancel }),
    );
    await user.click(within(dialog()).getByRole('button', { name: strings.common.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(privacyApi.eraseAll).not.toHaveBeenCalled();
    expect(await localCounts()).toEqual([1, 1, 1, 1]);
  });

  it('Apagar tudo stays disabled until the field is exactly APAGAR: apagar keeps it disabled, APAGAR enables it', async () => {
    const user = userEvent.setup();
    render(<EraseDialog summary={SUMMARY} onCancel={vi.fn()} />);
    const confirm = within(dialog()).getByRole('button', { name: s.eraseConfirm });
    expect(confirm).toBeDisabled();
    await user.type(field(), 'apagar');
    expect(confirm).toBeDisabled();
    await user.clear(field());
    await user.type(field(), 'APAGAR');
    expect(confirm).toBeEnabled();
    await user.type(field(), 'x');
    expect(confirm).toBeDisabled();
  });

  it('confirming erases on the server first, then clears the four IndexedDB stores, then goes to / — with aria-busy and Apagando… meanwhile', async () => {
    const user = userEvent.setup();
    const assign = mockLocation();
    const onErased = vi.fn();
    let release!: () => void;
    vi.mocked(privacyApi.eraseAll).mockImplementationOnce(
      () =>
        new Promise<void>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    render(<EraseDialog summary={SUMMARY} onCancel={vi.fn()} onErased={onErased} />);
    await user.type(field(), 'APAGAR');
    const confirm = within(dialog()).getByRole('button', { name: s.eraseConfirm });
    await user.click(confirm);
    expect(privacyApi.eraseAll).toHaveBeenCalledTimes(1);
    expect(privacyApi.eraseAll).toHaveBeenCalledWith('APAGAR');
    const alert = dialog();
    expect(alert).toHaveAttribute('aria-busy', 'true');
    expect(within(alert).getByRole('button', { name: s.eraseBusy })).toBeDisabled();
    expect(within(alert).getByRole('button', { name: strings.common.cancel })).toBeDisabled();
    // the server has not answered yet: nothing on the device is touched
    expect(await localCounts()).toEqual([1, 1, 1, 1]);
    expect(assign).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await act(async () => {
      release();
    });
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'));
    expect(await localCounts()).toEqual([0, 0, 0, 0]);
    expect(onErased).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a rejected erase keeps the dialog with eraseError as an alert, clears nothing locally and empties the field; APAGAR again retries', async () => {
    const user = userEvent.setup();
    const assign = mockLocation();
    vi.mocked(privacyApi.eraseAll).mockRejectedValueOnce(new ApiError(0, 'network error'));
    render(<EraseDialog summary={SUMMARY} onCancel={vi.fn()} />);
    await user.type(field(), 'APAGAR');
    await user.click(within(dialog()).getByRole('button', { name: s.eraseConfirm }));
    const alert = await within(dialog()).findByRole('alert');
    expect(alert).toHaveTextContent(s.eraseError);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).not.toHaveAttribute('aria-busy');
    expect(field()).toHaveValue('');
    expect(within(dialog()).getByRole('button', { name: s.eraseConfirm })).toBeDisabled();
    expect(await localCounts()).toEqual([1, 1, 1, 1]);
    expect(assign).not.toHaveBeenCalled();
    await user.type(field(), 'APAGAR');
    await user.click(within(dialog()).getByRole('button', { name: s.eraseConfirm }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'));
    expect(privacyApi.eraseAll).toHaveBeenCalledTimes(2);
    expect(await localCounts()).toEqual([0, 0, 0, 0]);
  });

  it('a failure of the local half keeps the dialog with the error sentence (the reload never happens)', async () => {
    const user = userEvent.setup();
    const assign = mockLocation();
    vi.spyOn(idbModule, 'clearLocalData').mockRejectedValueOnce(new Error('quota'));
    render(<EraseDialog summary={SUMMARY} onCancel={vi.fn()} />);
    await user.type(field(), 'APAGAR');
    await user.click(within(dialog()).getByRole('button', { name: s.eraseConfirm }));
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(s.eraseError);
    expect(assign).not.toHaveBeenCalled();
    expect(field()).toHaveValue('');
  });

  it('returns focus to the opener when the page unmounts it', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const view = render(<EraseDialog summary={SUMMARY} onCancel={vi.fn()} />);
    expect(document.activeElement).not.toBe(opener);
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});

describe('isEraseWord', () => {
  it('is an exact match: the word and nothing else — no trim, no case folding, no extra character', () => {
    expect(isEraseWord('APAGAR')).toBe(true);
    expect(isEraseWord('APAGAR ')).toBe(false);
    expect(isEraseWord(' APAGAR')).toBe(false);
    expect(isEraseWord('apagar')).toBe(false);
    expect(isEraseWord('Apagar')).toBe(false);
    expect(isEraseWord('APAGA')).toBe(false);
    expect(isEraseWord('APAGARR')).toBe(false);
    expect(isEraseWord('')).toBe(false);
  });
});

describe('privacy.css · erase dialog', () => {
  // Read inside the test: a missing stylesheet must fail the test, not the file at collection
  const css = (): string =>
    readFileSync(resolve(process.cwd(), 'src/features/privacy/privacy.css'), 'utf8');

  it('puts the erase confirm on the soft danger surface, the field at 44 px, the disabled destructive button faded; tokens only', () => {
    expect(css()).not.toMatch(/#[0-9A-Fa-f]{3,6}\b|rgba?\(/);
    expect(css()).toMatch(/\.confirm--erase\s*\{[^}]*background:\s*var\(--color-danger-soft\)/s);
    expect(css()).toMatch(/\.priv__erase-input\s*\{[^}]*min-height:\s*44px/s);
    expect(css()).toMatch(/\.confirm--erase \.btn--danger:disabled\s*\{[^}]*opacity:\s*0\.45/s);
  });
});
