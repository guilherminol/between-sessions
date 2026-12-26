import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { strings } from '@/i18n';
import { ApiError } from '@/lib/api';
import { interpolate } from '@/lib/format';

import * as aiApi from '@/features/ai/api';
import { getAiConsentState, resetAiConsentForTests } from '@/features/ai/useAiConsent';

import {
  candidates,
  type Connection,
  deleteNote,
  eraseAudio,
  fetchAudio,
  getNote,
  link,
  listConnections,
  type Note,
  unlink,
  updateNote,
} from './api';
import { NoteSheet, type NoteSheetProps } from './NoteSheet';
import { applyPatch, note, stubObjectUrl, unstubObjectUrl, verbatim } from './test-helpers';

vi.mock('./api', async () => {
  const { mockNotesApi } = await import('./test-helpers');
  return mockNotesApi();
});

const NOTE = note();
const n = strings.notes;
const BYTES = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' });
/** `GET /api/ai/status` in the sheet tests: consent already given, Groq with ZDR. */
const AI_GIVEN: aiApi.AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

function renderSheet(props: Partial<NoteSheetProps> = {}) {
  const onClose = vi.fn();
  const onDeleted = vi.fn();
  const utils = render(
    <NoteSheet
      noteId={7}
      existingTags={[{ id: 2, name: 'Culpa', kind: 'emotion', usage_count: 3 }]}
      onClose={onClose}
      onDeleted={onDeleted}
      {...props}
    />,
  );
  return { ...utils, onClose, onDeleted };
}

async function openEditor(): Promise<HTMLElement> {
  await userEvent.click(await screen.findByRole('button', { name: strings.notes.edit }));
  return screen.findByRole('textbox', { name: strings.notes.titleLabel });
}

describe('NoteSheet', () => {
  beforeEach(() => {
    stubObjectUrl();
    vi.mocked(getNote).mockResolvedValue(note());
    vi.mocked(updateNote).mockImplementation(async (_id, patch) => applyPatch(note(), patch));
    vi.mocked(fetchAudio).mockResolvedValue(BYTES);
    vi.mocked(eraseAudio).mockResolvedValue(undefined);
    vi.mocked(deleteNote).mockResolvedValue(undefined);
    vi.mocked(listConnections).mockResolvedValue([]);
    vi.mocked(candidates).mockResolvedValue([]);
    vi.mocked(link).mockResolvedValue([]);
    vi.mocked(unlink).mockResolvedValue(undefined);
  });
  afterEach(() => {
    vi.clearAllMocks();
    unstubObjectUrl();
  });

  it('is a modal bottom sheet named Nota with the title, the verbatim body and the meta line', async () => {
    renderSheet();
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName(strings.notes.title);
    expect(dialog).toHaveClass('vs-sheet');
    expect(dialog.parentElement).toHaveClass('vs-root');
    expect(await screen.findByRole('heading', { level: 3, name: NOTE.title })).toHaveClass(
      'ns__title',
    );
    const text = screen.getByText(verbatim(NOTE.body));
    expect(text).toHaveClass('ns__text');
    expect(text.textContent).toBe(NOTE.body); // line breaks survive (pre-wrap in notes.css)
    expect(screen.getByText(`Hoje · ${strings.notes.sourceVoice}`)).toHaveClass('ns__meta');
    expect(screen.getByRole('button', { name: strings.notes.back })).toBeInTheDocument();
    // The raw transcript lives only behind Texto bruto (Task 4), never on the sheet itself.
    expect(screen.queryByText(verbatim(NOTE.raw_transcript))).toBeNull();
    expect(getNote).toHaveBeenCalledWith(7);
    // No kept audio: no player, no fetch.
    expect(screen.queryByText(strings.notes.audioSection)).toBeNull();
    expect(fetchAudio).not.toHaveBeenCalled();
  });

  it('shows the typed source for a typed note', async () => {
    vi.mocked(getNote).mockResolvedValue(note({ source: 'text', raw_transcript: null }));
    renderSheet();
    expect(await screen.findByText(`Hoje · ${strings.notes.sourceText}`)).toBeInTheDocument();
  });

  it('opens the status menu from the pill with the four statuses and applies Rola at once', async () => {
    renderSheet();
    const pill = await screen.findByRole('button', { name: strings.notes.status.para_levar });
    expect(pill).toHaveAttribute('aria-haspopup', 'menu');
    expect(pill).toHaveAttribute('aria-expanded', 'false');
    expect(pill).toHaveAttribute('data-status', 'para_levar');
    await userEvent.click(pill);
    const menu = screen.getByRole('menu');
    expect(menu).toHaveAccessibleName(strings.notes.statusLabel);
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((item) => item.textContent)).toEqual([
      strings.notes.status.para_levar,
      strings.notes.status.citado,
      strings.notes.status.rola,
      strings.notes.status.nao_rolar,
    ]);
    expect(items[0]).toHaveAttribute('aria-checked', 'true');
    expect(items[2]).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(screen.getByRole('menuitemradio', { name: strings.notes.status.rola }));
    expect(updateNote).toHaveBeenCalledWith(7, { status: 'rola' });
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: strings.notes.status.rola })).toHaveAttribute(
        'data-status',
        'rola',
      ),
    );
  });

  it('keeps the previous status and shows the alert when the status change fails', async () => {
    vi.mocked(updateNote).mockRejectedValueOnce(new ApiError(500, 'boom'));
    renderSheet();
    await userEvent.click(
      await screen.findByRole('button', { name: strings.notes.status.para_levar }),
    );
    await userEvent.click(screen.getByRole('menuitemradio', { name: strings.notes.status.citado }));
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.saveError);
    expect(
      screen.getByRole('button', { name: strings.notes.status.para_levar }),
    ).toBeInTheDocument();
  });

  it('Escape closes only the menu and keeps focus on the pill', async () => {
    const { onClose } = renderSheet();
    const pill = await screen.findByRole('button', { name: strings.notes.status.para_levar });
    await userEvent.click(pill);
    const menu = screen.getByRole('menu');
    expect(menu).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(pill);
    expect(pill).toHaveAttribute('aria-expanded', 'false');
  });

  it('arrow keys move through the menu and Enter applies the focused status', async () => {
    renderSheet();
    await userEvent.click(
      await screen.findByRole('button', { name: strings.notes.status.para_levar }),
    );
    expect(document.activeElement).toBe(
      screen.getByRole('menuitemradio', { name: strings.notes.status.para_levar }),
    );
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(updateNote).toHaveBeenCalledWith(7, { status: 'citado' });
  });

  it('Editar shows two labeled textareas with the current values and the limits; the raw stays out', async () => {
    renderSheet();
    const title = await openEditor();
    const body = screen.getByRole('textbox', { name: strings.notes.bodyLabel });
    expect(title).toHaveValue(NOTE.title);
    expect(body).toHaveValue(NOTE.body);
    expect(title).toHaveAttribute('maxlength', '80');
    expect(body).toHaveAttribute('maxlength', '20000');
    expect(title).toHaveClass('ns__input-title');
    expect(body).toHaveClass('ns__input-body');
    expect(screen.queryByText(verbatim(NOTE.raw_transcript))).toBeNull();
    expect(screen.queryByRole('heading', { name: NOTE.title })).toBeNull();
    expect(screen.getByRole('button', { name: strings.notes.save })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: strings.notes.cancel })).toBeInTheDocument();
  });

  it('Cancelar returns to view mode without a request', async () => {
    renderSheet();
    const title = await openEditor();
    await userEvent.type(title, '!');
    await userEvent.click(screen.getByRole('button', { name: strings.notes.cancel }));
    expect(screen.queryByRole('textbox', { name: strings.notes.titleLabel })).toBeNull();
    expect(screen.getByRole('heading', { name: NOTE.title })).toBeInTheDocument();
    expect(updateNote).not.toHaveBeenCalled();
  });

  it('Salvar alterações sends title and body, shows Salvando… while pending and ignores Escape', async () => {
    let release: (next: Note) => void = () => undefined;
    vi.mocked(updateNote).mockImplementationOnce(
      () =>
        new Promise<Note>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    const { onClose } = renderSheet();
    const title = await openEditor();
    await userEvent.clear(title);
    await userEvent.type(title, 'Novo título');
    const back = screen.getByRole('button', { name: strings.notes.back });
    expect(back).toHaveAttribute('title', strings.notes.backDiscardsTitle);
    await userEvent.click(screen.getByRole('button', { name: strings.notes.save }));
    expect(updateNote).toHaveBeenCalledTimes(1);
    expect(updateNote).toHaveBeenCalledWith(7, { title: 'Novo título', body: NOTE.body });
    const saving = screen.getByRole('button', { name: strings.notes.saving });
    expect(saving).toBeDisabled();
    expect(screen.getByRole('button', { name: strings.notes.cancel })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(back).toBeDisabled();
    await userEvent.click(back);
    expect(onClose).not.toHaveBeenCalled();
    release({ ...note(), title: 'Novo título' });
    expect(await screen.findByRole('heading', { name: 'Novo título' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: strings.notes.titleLabel })).toBeNull();
  });

  it('a rejected save shows the alert and keeps the edits', async () => {
    vi.mocked(updateNote).mockRejectedValueOnce(new ApiError(500, 'boom'));
    renderSheet();
    const title = await openEditor();
    await userEvent.clear(title);
    await userEvent.type(title, 'Novo título');
    await userEvent.click(screen.getByRole('button', { name: strings.notes.save }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(strings.notes.saveError);
    expect(screen.getByRole('textbox', { name: strings.notes.titleLabel })).toHaveValue(
      'Novo título',
    );
    expect(screen.getByRole('textbox', { name: strings.notes.bodyLabel })).toHaveValue(NOTE.body);
    expect(screen.getByRole('button', { name: strings.notes.save })).toBeEnabled();
  });

  it('a blank title cannot be saved', async () => {
    renderSheet();
    const title = await openEditor();
    await userEvent.clear(title);
    expect(screen.getByRole('button', { name: strings.notes.save })).toBeDisabled();
  });

  it('a tag chip saves at once, capitalized, through updateNote', async () => {
    renderSheet();
    await screen.findByRole('heading', { name: NOTE.title });
    await userEvent.click(screen.getByRole('button', { name: 'Culpa' }));
    expect(updateNote).toHaveBeenCalledWith(7, { tags: ['Ansiedade', 'Culpa'] });
    await userEvent.type(
      screen.getByRole('textbox', { name: strings.voice.tags.label }),
      'cansaço{Enter}',
    );
    expect(updateNote).toHaveBeenLastCalledWith(7, { tags: ['Ansiedade', 'Culpa', 'Cansaço'] });
  });

  it('Voltar and Escape close the sheet, and focus returns to the opener', async () => {
    const opener = document.createElement('button');
    opener.textContent = 'Abrir nota';
    document.body.appendChild(opener);
    opener.focus();
    const { onClose, unmount } = renderSheet();
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(document.activeElement).toBe(dialog.querySelector('button:not([disabled])')),
    );
    await userEvent.click(screen.getByRole('button', { name: strings.notes.back }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();
    expect(document.activeElement).toBe(opener);
    document.body.removeChild(opener);
  });

  it('wraps Tab inside the sheet', async () => {
    renderSheet();
    const dialog = await screen.findByRole('dialog');
    await screen.findByRole('heading', { name: NOTE.title });
    const focusables = dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), textarea:not([disabled]), input:not([disabled])',
    );
    focusables[focusables.length - 1]?.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(dialog.querySelector('button:not([disabled])'));
  });

  it('shows the loading copy until the note arrives', async () => {
    let release: (next: Note) => void = () => undefined;
    vi.mocked(getNote).mockImplementationOnce(
      () =>
        new Promise<Note>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    renderSheet();
    expect(screen.getByText(strings.common.loading)).toBeInTheDocument();
    release(note());
    expect(await screen.findByRole('heading', { name: NOTE.title })).toBeInTheDocument();
  });

  it('a failed load shows the generic error with Tentar de novo, which reloads', async () => {
    vi.mocked(getNote).mockRejectedValueOnce(new ApiError(0, 'network error'));
    renderSheet();
    expect(await screen.findByRole('alert')).toHaveTextContent(strings.common.errors.generic);
    await userEvent.click(screen.getByRole('button', { name: strings.common.retry }));
    expect(await screen.findByRole('heading', { name: NOTE.title })).toBeInTheDocument();
    expect(getNote).toHaveBeenCalledTimes(2);
  });

  it('loads another note when noteId changes', async () => {
    vi.mocked(getNote).mockResolvedValueOnce(note());
    const { rerender } = renderSheet();
    await screen.findByRole('heading', { name: NOTE.title });
    vi.mocked(getNote).mockResolvedValueOnce(note({ id: 8, title: 'Outra nota' }));
    rerender(<NoteSheet noteId={8} existingTags={[]} onClose={vi.fn()} onDeleted={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Outra nota' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: NOTE.title })).toBeNull();
  });

  describe('kept audio (C12)', () => {
    beforeEach(async () => {
      vi.mocked(getNote).mockResolvedValue(note({ has_audio: true }));
    });

    it('renders the editorial player under Áudio guardado with the hint, fetching the bytes once', async () => {
      renderSheet();
      expect(await screen.findByText(strings.notes.audioSection)).toHaveClass('ns__label');
      expect(screen.getByText(strings.notes.audioHint)).toBeInTheDocument();
      const play = await screen.findByRole('button', { name: strings.notes.playLabel });
      expect(play).toHaveClass('player__toggle');
      const audio = document.querySelector('audio');
      expect(audio).not.toBeNull();
      expect(audio).not.toHaveAttribute('controls'); // headless: no native bar, no download menu
      expect(audio?.getAttribute('src')).toMatch(/^blob:/);
      expect(fetchAudio).toHaveBeenCalledTimes(1);
      expect(vi.mocked(fetchAudio).mock.calls[0]?.[0]).toBe(7);
      expect(screen.getByRole('button', { name: strings.notes.eraseAudio })).toBeInTheDocument();
    });

    it('erasing only the audio removes the player and keeps the text', async () => {
      renderSheet();
      await screen.findByRole('button', { name: strings.notes.playLabel });
      await userEvent.click(screen.getByRole('button', { name: strings.notes.eraseAudio }));
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveAccessibleName(strings.notes.eraseAudio);
      expect(dialog).toHaveTextContent(strings.notes.eraseAudioBody);
      await userEvent.click(within(dialog).getByRole('button', { name: strings.notes.cancel }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(eraseAudio).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: strings.notes.eraseAudio }));
      await userEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', {
          name: strings.notes.eraseAudioConfirm,
        }),
      );
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: strings.notes.playLabel })).toBeNull(),
      );
      expect(eraseAudio).toHaveBeenCalledWith(7);
      expect(screen.queryByText(strings.notes.audioSection)).toBeNull();
      expect(screen.getByText(verbatim(NOTE.body))).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: NOTE.title })).toBeInTheDocument();
      expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    });
  });

  describe('deletion (C14)', () => {
    it('asks first, naming the kept audio, then calls deleteNote and onDeleted', async () => {
      vi.mocked(getNote).mockResolvedValue(note({ has_audio: true }));
      const { onDeleted, onClose } = renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      await userEvent.click(screen.getByRole('button', { name: strings.notes.deleteNote }));
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveAccessibleName(strings.notes.deleteNote);
      expect(dialog).toHaveTextContent(strings.notes.deleteBodyAudio);
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
      await userEvent.click(within(dialog).getByRole('button', { name: strings.notes.cancel }));
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(deleteNote).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: NOTE.title })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: strings.notes.deleteNote }));
      await userEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', {
          name: strings.notes.deleteConfirm,
        }),
      );
      await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(7));
      expect(deleteNote).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
    });

    it('names no audio for a note without one, and Escape only leaves the confirmation', async () => {
      const { onClose } = renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      await userEvent.click(screen.getByRole('button', { name: strings.notes.deleteNote }));
      const dialog = screen.getByRole('alertdialog');
      expect(dialog).toHaveTextContent(strings.notes.deleteBody);
      expect(dialog).not.toHaveTextContent(strings.notes.deleteBodyAudio);
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      expect(deleteNote).not.toHaveBeenCalled();
    });

    it('a failed deletion keeps the sheet and the confirmation with deleteError', async () => {
      vi.mocked(deleteNote).mockRejectedValueOnce(new ApiError(500, 'boom'));
      const { onDeleted } = renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      await userEvent.click(screen.getByRole('button', { name: strings.notes.deleteNote }));
      await userEvent.click(
        within(screen.getByRole('alertdialog')).getByRole('button', {
          name: strings.notes.deleteConfirm,
        }),
      );
      expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.deleteError);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: NOTE.title })).toBeInTheDocument();
      expect(onDeleted).not.toHaveBeenCalled();
    });

    it('nothing closes the sheet while the deletion is in flight', async () => {
      let release: () => void = () => undefined;
      vi.mocked(deleteNote).mockImplementationOnce(
        () =>
          new Promise<void>((resolvePromise) => {
            release = resolvePromise;
          }),
      );
      const { onDeleted, onClose } = renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      await userEvent.click(screen.getByRole('button', { name: strings.notes.deleteNote }));
      const dialog = screen.getByRole('alertdialog');
      await userEvent.click(
        within(dialog).getByRole('button', { name: strings.notes.deleteConfirm }),
      );
      expect(
        within(dialog).getByRole('button', { name: strings.notes.deleteConfirm }),
      ).toBeDisabled();
      await userEvent.keyboard('{Escape}');
      expect(screen.getByRole('button', { name: strings.notes.back })).toBeDisabled();
      await userEvent.click(screen.getByRole('button', { name: strings.notes.back }));
      expect(onClose).not.toHaveBeenCalled();
      release();
      await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(7));
    });
  });
  describe('connections and the bottom bar (C13, C15–C17)', () => {
    const LINKED: Connection = {
      id: 9,
      title: 'Culpa no domingo',
      occurred_at: new Date().toISOString(),
      status: 'citado',
      source: 'text',
    };
    const unlinkName = (title: string) => interpolate(strings.notes.unlinkFrom, { title });

    it('lists each connection as ↔ title with its date, the two-sheets hint and a one-tap Desvincular', async () => {
      vi.mocked(listConnections).mockResolvedValue([LINKED, { ...LINKED, id: 10, title: 'Outra' }]);
      renderSheet();
      const title = await screen.findByText(verbatim(`↔ ${LINKED.title}`));
      const item = title.closest('li');
      expect(item).toHaveClass('conn__item');
      expect(title).toHaveClass('conn__title');
      expect(item).toHaveTextContent(`Hoje · ${strings.notes.linkedHint}`);
      expect(screen.getByText('Outra')).toBeInTheDocument();
      expect(screen.getByText(strings.notes.connectionsSection)).toHaveClass('ns__label');
      await userEvent.click(screen.getByRole('button', { name: unlinkName(LINKED.title) }));
      expect(unlink).toHaveBeenCalledWith(7, 9);
      await waitFor(() => expect(listConnections).toHaveBeenCalledTimes(2)); // both lists refresh
    });

    it('shows the empty copy when there are no connections', async () => {
      renderSheet();
      expect(await screen.findByText(strings.notes.connectionsEmpty)).toBeInTheDocument();
      expect(listConnections).toHaveBeenCalledTimes(1);
      expect(listConnections).toHaveBeenCalledWith(7);
    });

    it('a failed connections load offers Tentar de novo instead of a crash', async () => {
      vi.mocked(listConnections).mockRejectedValueOnce(new ApiError(0, 'network error'));
      renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      const block = screen.getByText(strings.notes.connectionsSection).closest('.ns__block');
      expect(within(block as HTMLElement).getByRole('alert')).toHaveTextContent(
        strings.common.errors.generic,
      );
      await userEvent.click(
        within(block as HTMLElement).getByRole('button', { name: strings.common.retry }),
      );
      expect(await screen.findByText(strings.notes.connectionsEmpty)).toBeInTheDocument();
    });

    it('a failed unlink shows unlinkError and keeps the connection', async () => {
      vi.mocked(listConnections).mockResolvedValue([LINKED]);
      vi.mocked(unlink).mockRejectedValueOnce(new ApiError(500, 'boom'));
      renderSheet();
      await userEvent.click(await screen.findByRole('button', { name: unlinkName(LINKED.title) }));
      expect(await screen.findByRole('alert')).toHaveTextContent(strings.notes.unlinkError);
      expect(screen.getByText(LINKED.title)).toBeInTheDocument();
    });

    it('has a toolbar with Texto bruto, Conectar and Pergunta IA (the Phase 4 drawer opens below)', async () => {
      renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      const bar = screen.getByRole('toolbar');
      expect(bar).toHaveClass('ns__bar');
      expect(within(bar).getByRole('button', { name: strings.notes.barRaw })).toBeEnabled();
      expect(within(bar).getByRole('button', { name: strings.notes.barConnect })).toBeEnabled();
      const ask = within(bar).getByRole('button', { name: new RegExp(strings.notes.barAsk) });
      // Phase 4: the Phase 3 placeholder is gone; the button is a real door to the Pergunta IA drawer.
      expect(ask).not.toHaveAttribute('title');
      expect(ask).toHaveAccessibleName(strings.notes.barAsk);
    });

    it('Texto bruto opens a drawer named Transcrição bruta with the verbatim mono text; Escape closes only the drawer', async () => {
      const { onClose } = renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      const rawButton = within(screen.getByRole('toolbar')).getByRole('button', {
        name: strings.notes.barRaw,
      });
      await userEvent.click(rawButton);
      const drawer = await screen.findByRole('dialog', { name: strings.notes.rawTitle });
      expect(drawer).toHaveAttribute('aria-modal', 'true');
      expect(drawer).toHaveClass('vs-sheet');
      expect(drawer).toContainElement(screen.getByText(strings.notes.rawHeading));
      const raw = screen.getByText(verbatim(NOTE.raw_transcript));
      expect(raw.closest('.vs-raw')).not.toBeNull();
      expect(drawer).toContainElement(document.activeElement as HTMLElement);
      await userEvent.keyboard('{Escape}');
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: strings.notes.rawTitle })).toBeNull(),
      );
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('heading', { name: NOTE.title })).toBeInTheDocument();
      await waitFor(() => expect(document.activeElement).toBe(rawButton));
    });

    it('Tab stays inside the open drawer while the sheet behind is covered', async () => {
      renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      await userEvent.click(
        within(screen.getByRole('toolbar')).getByRole('button', { name: strings.notes.barConnect }),
      );
      const drawer = await screen.findByRole('dialog', { name: strings.notes.connectTitle });
      const focusables = drawer.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled])',
      );
      focusables[focusables.length - 1]?.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(focusables[0]);
      await userEvent.tab({ shift: true });
      expect(document.activeElement).toBe(focusables[focusables.length - 1]);
      expect(drawer).toContainElement(document.activeElement as HTMLElement);
    });

    it('the raw drawer explains a typed note has no raw text', async () => {
      vi.mocked(getNote).mockResolvedValue(note({ source: 'text', raw_transcript: null }));
      renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      await userEvent.click(
        within(screen.getByRole('toolbar')).getByRole('button', { name: strings.notes.barRaw }),
      );
      expect(await screen.findByText(strings.notes.rawNone)).toBeInTheDocument();
    });

    it('Conectar opens the connect drawer over the sheet; Fechar returns to the bar', async () => {
      const { onClose } = renderSheet();
      await screen.findByRole('heading', { name: NOTE.title });
      const connect = within(screen.getByRole('toolbar')).getByRole('button', {
        name: strings.notes.barConnect,
      });
      await userEvent.click(connect);
      const drawer = await screen.findByRole('dialog', { name: strings.notes.connectTitle });
      expect(within(drawer).getByRole('searchbox')).toBeInTheDocument();
      expect(candidates).toHaveBeenCalledWith(7, '');
      await userEvent.click(within(drawer).getByRole('button', { name: strings.notes.close }));
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: strings.notes.connectTitle })).toBeNull(),
      );
      expect(onClose).not.toHaveBeenCalled();
      await waitFor(() => expect(document.activeElement).toBe(connect));
    });

    it('linking from the drawer refreshes the inline list', async () => {
      vi.mocked(listConnections).mockResolvedValue([]);
      vi.mocked(candidates).mockResolvedValue([
        {
          id: 11,
          title: 'Trabalho e ansiedade',
          occurred_at: new Date().toISOString(),
          source: 'text',
          shared_tags: 2,
          snippet: null,
        },
      ]);
      vi.mocked(link).mockResolvedValue([]);
      vi.mocked(listConnections)
        .mockResolvedValueOnce([])
        .mockResolvedValue([{ ...LINKED, id: 11, title: 'Trabalho e ansiedade' }]);
      renderSheet();
      await screen.findByText(strings.notes.connectionsEmpty);
      await userEvent.click(
        within(screen.getByRole('toolbar')).getByRole('button', { name: strings.notes.barConnect }),
      );
      const drawer = await screen.findByRole('dialog', { name: strings.notes.connectTitle });
      await userEvent.click(
        within(drawer).getByRole('button', { name: strings.notes.connectAction }),
      );
      expect(link).toHaveBeenCalledWith(7, 11);
      expect(await screen.findByText(verbatim('↔ Trabalho e ansiedade'))).toBeInTheDocument();
    });

    it('tapping a linked note in the drawer opens it in the same sheet through onOpenNote', async () => {
      vi.mocked(listConnections).mockResolvedValue([LINKED]);
      const onOpenNote = vi.fn();
      renderSheet({ onOpenNote });
      await screen.findByText(verbatim(`↔ ${LINKED.title}`));
      await userEvent.click(
        within(screen.getByRole('toolbar')).getByRole('button', { name: strings.notes.barConnect }),
      );
      const drawer = await screen.findByRole('dialog', { name: strings.notes.connectTitle });
      await userEvent.click(within(drawer).getByRole('button', { name: LINKED.title }));
      expect(onOpenNote).toHaveBeenCalledWith(9);
      await waitFor(() =>
        expect(screen.queryByRole('dialog', { name: strings.notes.connectTitle })).toBeNull(),
      );
    });
  });
});

describe('NoteSheet · Phase 4 (contained AI, plan 04-03)', () => {
  beforeEach(() => {
    // The same Phase 3 stack as the outer describe: this one is top-level, so nothing leaks in
    // from the earlier tests (the suite once relied on that leak and went order-dependent).
    stubObjectUrl();
    vi.mocked(getNote).mockResolvedValue(note());
    vi.mocked(updateNote).mockImplementation(async (_id, patch) => applyPatch(note(), patch));
    vi.mocked(fetchAudio).mockResolvedValue(BYTES);
    vi.mocked(eraseAudio).mockResolvedValue(undefined);
    vi.mocked(deleteNote).mockResolvedValue(undefined);
    vi.mocked(listConnections).mockResolvedValue([]);
    vi.mocked(candidates).mockResolvedValue([]);
    vi.mocked(link).mockResolvedValue([]);
    vi.mocked(unlink).mockResolvedValue(undefined);
    resetAiConsentForTests();
    vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(AI_GIVEN);
    vi.spyOn(aiApi, 'organizeText').mockResolvedValue({ ok: true, value: { body: 'ok' } });
    vi.spyOn(aiApi, 'rewriteText').mockResolvedValue({ ok: true, value: { body: 'ok' } });
    vi.spyOn(aiApi, 'suggestTags').mockResolvedValue({ ok: true, value: { tags: [] } });
    vi.spyOn(aiApi, 'localPatterns').mockResolvedValue({ ok: true, value: { local: [] } });
    vi.spyOn(aiApi, 'synthesizePattern').mockResolvedValue({
      ok: true,
      value: { local: [], synth: '', note_ids: [], related: [] },
    });
    vi.spyOn(aiApi, 'askQuestions').mockResolvedValue({
      ok: true,
      value: { questions: [] },
    });
    vi.spyOn(aiApi, 'suggestConnections').mockResolvedValue({
      ok: true,
      value: { suggestions: [] },
    });
  });
  afterEach(() => {
    vi.clearAllMocks();
    unstubObjectUrl();
  });

  it('renders the ✦ action row under the note text and nothing AI-related before a tap', async () => {
    renderSheet({ onOpenNote: vi.fn() });
    await screen.findByRole('heading', { name: NOTE.title });
    const row = screen.getByRole('group', { name: n.aiActionsLabel });
    expect(row).toHaveClass('ai-actions');
    expect(within(row).getByRole('button', { name: n.aiOrganize })).toBeEnabled();
    expect(within(row).getByRole('button', { name: n.aiRewrite })).toBeEnabled();
    expect(within(row).getByRole('button', { name: n.aiTags })).toBeEnabled();
    // A voice note has no Texto original button: its original is the raw transcript.
    expect(
      within(screen.getByRole('toolbar')).queryByRole('button', { name: n.barOriginal }),
    ).toBeNull();
    // DOM order: the row follows the text and precedes the tags block.
    const text = screen.getByText(verbatim(NOTE.body));
    expect(text.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Nothing AI runs before a tap: only the radar's local SQL read happens on open (D-03).
    expect(aiApi.localPatterns).toHaveBeenCalledTimes(1);
    expect(aiApi.getAiStatus).not.toHaveBeenCalled();
    expect(aiApi.organizeText).not.toHaveBeenCalled();
    expect(aiApi.rewriteText).not.toHaveBeenCalled();
    expect(aiApi.suggestTags).not.toHaveBeenCalled();
    expect(aiApi.synthesizePattern).not.toHaveBeenCalled();
    expect(aiApi.askQuestions).not.toHaveBeenCalled();
  });

  it('✦ Organizar texto opens the preview; Aceitar PATCHes only body and the raw transcript is never sent', async () => {
    vi.spyOn(aiApi, 'organizeText').mockResolvedValue({
      ok: true,
      value: { body: 'Percebi que penso tanto antes de agir que travo.' },
    });
    renderSheet();
    await screen.findByRole('heading', { name: NOTE.title });
    await userEvent.click(screen.getByRole('button', { name: n.aiOrganize }));
    const preview = await screen.findByRole('region', { name: n.aiPreviewTitle });
    expect(preview).toHaveTextContent(n.aiPreviewHint);
    // The note text is still the original until Aceitar.
    expect(screen.getByText(verbatim(NOTE.body))).toBeInTheDocument();
    await userEvent.click(within(preview).getByRole('button', { name: n.aiAccept }));
    await waitFor(() =>
      expect(updateNote).toHaveBeenCalledWith(7, {
        body: 'Percebi que penso tanto antes de agir que travo.',
        preserve_original: true,
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(n.aiAccepted);
    expect(screen.queryByRole('region', { name: n.aiPreviewTitle })).toBeNull();
    // Nothing but `body` (plus the snapshot flag) was ever sent: the raw transcript is immutable.
    const patches = vi.mocked(updateNote).mock.calls.map((call) => call[1]);
    expect(patches.every((patch) => !('raw_transcript' in patch))).toBe(true);
    expect(patches.every((patch) => patch.preserve_original === true)).toBe(true);
    // A voice note keeps no original_body: the raw transcript is its original, so no new button.
    expect(
      within(screen.getByRole('toolbar')).queryByRole('button', { name: n.barOriginal }),
    ).toBeNull();
  });

  // --- Phase 4 polish: ✦ Reescrever and the Texto original drawer ----------------------------

  it('✦ Reescrever shows the Texto reescrito preview; Aceitar PATCHes body with preserve_original, the bar gains Texto original and Restaurar original brings the first text back', async () => {
    const typed = note({
      source: 'text',
      raw_transcript: null,
      title: 'tipo fiquei travada na reuniao',
      body: 'tipo fiquei travada na reuniao, a cabeca em branco',
    });
    let current = typed;
    vi.mocked(getNote).mockImplementation(async () => current);
    vi.spyOn(aiApi, 'rewriteText').mockResolvedValue({
      ok: true,
      value: { body: 'Em outras palavras: fiquei travada na reunião, a cabeça em branco' },
    });
    vi.mocked(updateNote).mockImplementation(async (_id, patch) => {
      current = applyPatch(current, patch);
      return current;
    });
    renderSheet();
    await screen.findByRole('heading', { name: typed.title });
    const bar = screen.getByRole('toolbar');
    expect(within(bar).queryByRole('button', { name: n.barOriginal })).toBeNull(); // nothing to restore yet
    await userEvent.click(screen.getByRole('button', { name: n.aiRewrite }));
    expect(await screen.findByRole('region', { name: n.aiRewriteTitle })).toHaveTextContent(
      n.aiRewriteHint,
    );
    expect(screen.getByText(verbatim(typed.body))).toBeInTheDocument(); // still the original until Aceitar
    expect(
      within(screen.getByRole('region', { name: n.aiRewriteTitle })).getByRole('textbox', {
        name: n.aiRewriteLabel,
      }),
    ).toHaveValue('Em outras palavras: fiquei travada na reunião, a cabeça em branco');
    await userEvent.click(
      within(screen.getByRole('region', { name: n.aiRewriteTitle })).getByRole('button', {
        name: n.aiAccept,
      }),
    );
    await waitFor(() =>
      expect(updateNote).toHaveBeenCalledWith(7, {
        body: 'Em outras palavras: fiquei travada na reunião, a cabeça em branco',
        preserve_original: true,
      }),
    );
    expect(
      await screen.findByText('Em outras palavras: fiquei travada na reunião, a cabeça em branco'),
    ).toBeInTheDocument();
    expect(
      (await screen.findAllByRole('status')).some((el) => el.textContent === n.aiAcceptedOriginal),
    ).toBe(true);
    expect(screen.queryByRole('region', { name: n.aiRewriteTitle })).toBeNull();
    // The bar gained Texto original; the drawer shows the immutable text and restores it.
    const original = await screen.findByRole('button', { name: n.barOriginal });
    await userEvent.click(original);
    const drawer = await screen.findByRole('dialog', { name: n.originalTitle });
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(within(drawer).getByText(verbatim(typed.body))).toBeInTheDocument();
    expect(within(drawer).getByText(n.originalHeading)).toBeInTheDocument();
    expect(within(drawer).getByText(n.originalHint)).toBeInTheDocument();
    expect(within(drawer).queryByRole('textbox')).toBeNull(); // read-only, like Texto bruto
    await userEvent.click(within(drawer).getByRole('button', { name: n.originalRestore }));
    await waitFor(() => expect(updateNote).toHaveBeenLastCalledWith(7, { body: typed.body }));
    await waitFor(() => expect(drawer).not.toBeInTheDocument());
    expect(await screen.findByText(verbatim(typed.body))).toBeInTheDocument();
    // One status at a time: the "Texto atualizado" notice gives way to the restored one.
    await waitFor(() =>
      expect(screen.getAllByRole('status').map((el) => el.textContent)).toEqual([
        n.originalRestored,
      ]),
    );
    // The snapshot is immutable: the original stays reachable after the restore, focus came back.
    expect(screen.getByRole('button', { name: n.barOriginal })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: n.barOriginal })).toHaveFocus());
    expect(aiApi.rewriteText).toHaveBeenCalledTimes(1);
    expect(aiApi.organizeText).not.toHaveBeenCalled();
  });

  it('the Texto original drawer closes on Escape with focus back on its bar button and Restaurar original keeps the drawer open on a failure', async () => {
    const typed = note({
      source: 'text',
      raw_transcript: null,
      title: 'Texto digitado',
      body: 'Texto reescrito',
      original_body: 'Texto digitado antes',
    });
    vi.mocked(getNote).mockResolvedValue(typed);
    vi.mocked(updateNote).mockRejectedValue(new ApiError(0, 'network error'));
    renderSheet();
    await screen.findByRole('heading', { name: typed.title });
    const opener = await screen.findByRole('button', { name: n.barOriginal });
    await userEvent.click(opener);
    const drawer = await screen.findByRole('dialog', { name: n.originalTitle });
    expect(within(drawer).getByText(verbatim(typed.original_body))).toBeInTheDocument();
    expect(within(drawer).queryByText(verbatim(typed.body))).toBeNull(); // the rewritten text is not here
    await userEvent.click(within(drawer).getByRole('button', { name: n.originalRestore }));
    expect(await within(drawer).findByRole('alert')).toHaveTextContent(n.saveError);
    expect(drawer).toBeInTheDocument(); // nothing lost, nothing closed
    expect(screen.getByText(verbatim(typed.body))).toBeInTheDocument(); // the note did not change
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(drawer).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('the bar ✦ Pergunta IA is enabled with consent, opens the drawer, and Escape closes it with focus back on the button', async () => {
    vi.spyOn(aiApi, 'askQuestions').mockResolvedValue({
      ok: true,
      value: { questions: ['O que você percebeu nesse momento?'] },
    });
    renderSheet();
    await screen.findByRole('heading', { name: NOTE.title });
    const bar = screen.getByRole('toolbar');
    const ask = within(bar).getByRole('button', { name: n.barAsk });
    expect(ask).toBeEnabled();
    expect(within(ask).queryByText(/em\s+breve/)).toBeNull();
    await userEvent.click(ask);
    const drawer = await screen.findByRole('dialog', { name: n.askTitle });
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(within(drawer).getByText(n.askEmptyBody)).toBeInTheDocument();
    expect(aiApi.askQuestions).not.toHaveBeenCalled(); // nothing AI on open
    await userEvent.click(within(drawer).getByRole('button', { name: n.askGenerate }));
    const list = await screen.findByRole('list', { name: n.askLabel });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(drawer).not.toBeInTheDocument());
    await waitFor(() => expect(ask).toHaveFocus());
    expect(aiApi.askQuestions).toHaveBeenCalledTimes(1);
  });

  it('the pattern radar sits between the tags block and the connections, reading only the local part on open', async () => {
    vi.mocked(aiApi.localPatterns).mockResolvedValue({
      ok: true,
      value: {
        local: [
          {
            kind: 'tag',
            tag: 'Ansiedade',
            count: 2,
            weeks: 2,
            note_ids: [3, 7],
            notes: [
              { id: 3, title: 'Outra nota' },
              { id: 7, title: NOTE.title },
            ],
          },
        ],
      },
    });
    renderSheet();
    await screen.findByRole('heading', { name: NOTE.title });
    const radar = await screen.findByRole('region', { name: n.radarTitle });
    const tagsEditor = screen.getByRole('button', { name: 'Cansaço' }).closest('.vs-tags');
    const connections = document.querySelector('.ns__block--connections');
    expect(tagsEditor).not.toBeNull();
    expect(connections).not.toBeNull();
    expect(
      tagsEditor!.compareDocumentPosition(radar) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      radar.compareDocumentPosition(connections!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(radar).getByRole('list', { name: n.radarLocalLabel })).toHaveTextContent(
      interpolate(n.radarTagWeeksOther, { tag: 'Ansiedade', n: 2, weeks: 2 }),
    );
    expect(aiApi.localPatterns).toHaveBeenCalledWith(7);
    expect(aiApi.synthesizePattern).not.toHaveBeenCalled();
    expect(aiApi.getAiStatus).not.toHaveBeenCalled();
  });

  it('the bar ✦ Pergunta IA is disabled with the consentRequired hint once consent was declined', async () => {
    vi.mocked(aiApi.getAiStatus).mockResolvedValue({
      ...AI_GIVEN,
      consent: { given: false, at: null },
    });
    renderSheet();
    await screen.findByRole('heading', { name: NOTE.title });
    const ask = within(screen.getByRole('toolbar')).getByRole('button', { name: n.barAsk });
    // The store learns the status lazily: the first ✦ tap resolves it; here we prime it through
    // the row's organize button (decline path is the AiActions test's job) — so prime via ensure.
    await act(async () => {
      await getAiConsentState().refresh();
    });
    await waitFor(() => expect(ask).toBeDisabled());
    expect(screen.getAllByText(strings.ai.status.consentRequired).length).toBeGreaterThan(0);
    expect(within(ask).queryByText(/em\s+breve/)).toBeNull();
  });
});

describe('notes.css', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/features/notes/notes.css'), 'utf8');

  it('keeps the body verbatim with pre-wrap and uses design tokens only', () => {
    expect(css).toMatch(/\.ns__text\s*\{[^}]*white-space:\s*pre-wrap/);
    expect(css).not.toMatch(/#[0-9A-Fa-f]{3,6}\b|rgba?\(/);
  });

  it('ships the bottom-sheet classes from voice.css (imported, not redeclared)', () => {
    expect(css).not.toMatch(/\.vs-sheet\s*\{/);
    expect(css).not.toMatch(/\.vs-root\s*\{/);
    const sheet = readFileSync(resolve(process.cwd(), 'src/features/notes/NoteSheet.tsx'), 'utf8');
    expect(sheet).toContain("import '../voice/ui/voice.css';");
    expect(sheet).toContain("import './notes.css';");
  });
});
