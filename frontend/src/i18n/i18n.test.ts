import { describe, expect, it } from 'vitest';

import { getStrings, locale, strings, type Strings } from './index';
import { ptBR } from './pt-BR';

function leaves(obj: unknown, path = ''): Array<[string, string]> {
  if (typeof obj === 'string') return [[path, obj]];
  if (obj && typeof obj === 'object') {
    return Object.entries(obj).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
  }
  return [];
}

describe('i18n resource', () => {
  it('exposes one locale (pt-BR) and the same object through getStrings', () => {
    expect(locale).toBe('pt-BR');
    expect(getStrings()).toBe(strings);
  });

  it('has unique keys by construction (typed object literal) and no empty values', () => {
    const all = leaves(ptBR);
    const keys = all.map(([k]) => k);
    expect(new Set(keys).size).toBe(keys.length);
    for (const [, value] of all) {
      expect(
        value.trim().length,
        `empty string at ${keys[all.findIndex((e) => e[1] === value)]}`,
      ).toBeGreaterThan(0);
    }
  });

  it('carries the Inbox prompt from the Copywriting Contract', () => {
    expect((strings as Strings).inbox.prompt).toBe('O que passou pela cabeça agora?');
  });
});

describe('voice strings', () => {
  it('carry the Sketch 002 A copy and the suggested tags from the Copywriting Contract', () => {
    expect(strings.voice.recording.prompt).toBe('Pode falar, eu organizo depois');
    expect(strings.voice.recording.safePillOne).toBe('Salvo no celular · 1 parte');
    expect(strings.voice.recording.safePillOther).toBe('Salvo no celular · {n} partes');
    expect(strings.voice.tags.suggestedEmotions).toHaveLength(8);
    expect(strings.voice.tags.suggestedTriggers).toHaveLength(6);
    expect(strings.voice.provider.groq).toBe('Groq API');
    expect(strings.inbox.voice).toBe('Falar nota');
    expect(strings.inbox.chipVoice).toBe('voz');
  });
});
