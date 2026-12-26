import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ShareDocument } from './api';
import { copyToClipboard, documentText } from './shareText';

/** `navigator.clipboard` is absent in jsdom: each test declares the clipboard it needs. */
function declareClipboard(writeText: ((text: string) => Promise<void>) | undefined): void {
  Object.defineProperty(navigator, 'clipboard', {
    value: writeText ? { writeText } : undefined,
    configurable: true,
  });
}

/** `document.execCommand` is not implemented in jsdom: the test decides what the legacy copy answers. */
function declareExecCommand(result: boolean | Error) {
  const execCommand = vi.fn(() => {
    if (result instanceof Error) throw result;
    return result;
  });
  Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
  return execCommand;
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
});

describe('copyToClipboard', () => {
  it('uses navigator.clipboard.writeText when present and resolves true (no textarea, no execCommand)', async () => {
    const writeText = vi.fn(async () => undefined);
    declareClipboard(writeText);
    const execCommand = declareExecCommand(true);
    await expect(copyToClipboard('x')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('x');
    expect(execCommand).not.toHaveBeenCalled();
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('without clipboard it creates a textarea with the text, selects it, calls execCommand("copy") and removes it', async () => {
    declareClipboard(undefined);
    const execCommand = declareExecCommand(true);
    const selected: HTMLTextAreaElement[] = [];
    const select = vi.spyOn(HTMLTextAreaElement.prototype, 'select').mockImplementation(function (
      this: HTMLTextAreaElement,
    ) {
      selected.push(this);
    });
    await expect(copyToClipboard('texto do resumo')).resolves.toBe(true);
    expect(selected).toHaveLength(1);
    const textarea = selected[0] as HTMLTextAreaElement;
    expect(textarea.value).toBe('texto do resumo');
    expect(execCommand).toHaveBeenCalledWith('copy');
    // select ran first, while the textarea was in the document; the textarea is gone afterwards
    expect(select.mock.invocationCallOrder[0]).toBeLessThan(
      execCommand.mock.invocationCallOrder[0] as number,
    );
    expect(document.body.contains(textarea)).toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('resolves false when execCommand cannot copy (the UI then says to copy the link by hand)', async () => {
    declareClipboard(undefined);
    declareExecCommand(false);
    await expect(copyToClipboard('x')).resolves.toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('resolves false when execCommand throws, and still removes the textarea', async () => {
    declareClipboard(undefined);
    declareExecCommand(new Error('unsupported command'));
    await expect(copyToClipboard('x')).resolves.toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('falls back to the textarea when writeText is rejected (permission denied or insecure context)', async () => {
    declareClipboard(
      vi.fn(async () => {
        throw new DOMException('Write permission denied', 'NotAllowedError');
      }),
    );
    const execCommand = declareExecCommand(true);
    await expect(copyToClipboard('x')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
  });
});

describe('documentText', () => {
  it('is the plain-text rendering the server built: `Só texto` copies document.text and never reassembles the notes (D-03)', () => {
    const doc: ShareDocument = {
      title: 'Resumo para a sessão',
      subtitle: 'Resumo pré-sessão · 26 de dez.',
      label: 'Gui',
      intro: 'Hoje acordei mais leve.',
      notes: [
        {
          title: 'Cena de série',
          body: 'Percebi que travo antes de agir.',
          date: '26 de dez.',
          tags: ['Ansiedade'],
        },
      ],
      commitments: ['Respirar antes de responder'],
      text: 'Resumo para a sessão\nDe Gui\nHoje acordei mais leve.\n\nCena de série\nPercebi que travo antes de agir.\n\nCombinados da semana:\n- Respirar antes de responder',
    };
    expect(documentText(doc)).toBe(doc.text);
    expect(documentText(doc)).toContain('Combinados da semana:');
  });
});
