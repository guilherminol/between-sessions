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

describe('ai strings', () => {
  it('exist as the `ai` resource with the consent, status, crisis, settings and providers blocks', () => {
    expect(ptBR.ai).toBeDefined();
    for (const block of ['consent', 'status', 'crisis', 'settings', 'providers'] as const) {
      const entries = leaves(ptBR.ai[block], `ai.${block}`);
      expect(entries.length, `ai.${block} has no string`).toBeGreaterThan(0);
      for (const [path, value] of entries) {
        expect(value.trim().length, `empty string at ${path}`).toBeGreaterThan(0);
      }
    }
  });

  it('carry the Copywriting Contract of the consent gate (04-UI-SPEC ai.ts)', () => {
    expect(strings.ai.consent.eyebrow).toBe('Uso de inteligência artificial');
    expect(strings.ai.consent.title).toBe('Antes de usar a IA');
    expect(strings.ai.consent.sendTitle).toBe('O que é enviado.');
    expect(strings.ai.consent.sendBody).toBe(
      'Só o texto da nota que você escolher — nada mais sai do seu diário.',
    );
    expect(strings.ai.consent.whoTitle).toBe('Para quem.');
    expect(strings.ai.consent.whoBodyExternal).toBe(
      '{provider}, API externa sem retenção de dados. Você pode trocar o provedor nos Ajustes.',
    );
    expect(strings.ai.consent.whoBodyLocal).toBe(
      '{provider}, rodando no seu próprio servidor. Nada sai daqui.',
    );
    expect(strings.ai.consent.neverTitle).toBe('O que nunca acontece.');
    expect(strings.ai.consent.neverBody).toBe(
      'A IA não aconselha, não diagnostica e não fala sem você pedir. Ela organiza, sugere e faz perguntas.',
    );
    expect(strings.ai.consent.legal).toBe(
      'Consentimento específico e destacado para tratar dado sensível de saúde (LGPD, art. 11). Você pode revogar quando quiser em Ajustes › IA.',
    );
    expect(strings.ai.consent.accept).toBe('Entendi e autorizo');
    expect(strings.ai.consent.decline).toBe('Agora não');
    expect(strings.ai.consent.saving).toBe('Registrando…');
    expect(strings.ai.consent.error).toBe('Não foi possível registrar. Tente de novo.');
  });

  it('carry the status messages, the crisis block and the Ajustes › IA card', () => {
    expect(strings.ai.status.refused).toBe(
      'A resposta veio fora do combinado e não foi mostrada. Tente de novo.',
    );
    expect(strings.ai.status.error).toBe('Não foi possível concluir agora. Tente de novo.');
    expect(strings.ai.status.consentRequired).toBe(
      'Autorize o uso de IA em Ajustes › IA para usar este recurso.',
    );
    expect(strings.ai.crisis.title).toBe('Um apoio agora');
    expect(strings.ai.crisis.lead).toBe(
      'Se você está pensando em se machucar, há gente disponível para conversar agora, de graça e em sigilo:',
    );
    expect(strings.ai.crisis.phone).toBe('CVV · ligue 188');
    expect(strings.ai.crisis.phoneHint).toBe('(24 horas, todos os dias).');
    expect(strings.ai.crisis.therapist).toBe(
      'Fale também com seu terapeuta ou com alguém de confiança. Este recurso não oferece aconselhamento.',
    );
    expect(strings.ai.settings.title).toBe('Inteligência artificial');
    expect(strings.ai.settings.providerLabel).toBe('Provedor de IA');
    expect(strings.ai.settings.sttLabel).toBe('Transcrição de voz');
    expect(strings.ai.settings.badgeExternalZdr).toBe('API externa · sem retenção (ZDR)');
    expect(strings.ai.settings.badgeExternal).toBe('API externa');
    expect(strings.ai.settings.badgeLocal).toBe('Local · nada sai do servidor');
    expect(strings.ai.settings.consentLabel).toBe('Consentimento');
    expect(strings.ai.settings.consentGiven).toBe('Autorizado em {date}');
    expect(strings.ai.settings.consentRevoked).toBe('Revogado em {date}');
    expect(strings.ai.settings.consentNone).toBe('Ainda não autorizado');
    expect(strings.ai.settings.hint).toBe(
      'A IA só roda quando você pede: organizar texto, sugerir tags e conexões, agrupar a pauta, sintetizar padrões e perguntas reflexivas. Nada é usado para treinar modelos.',
    );
    expect(strings.ai.settings.revoke).toBe('Revogar consentimento');
    expect(strings.ai.settings.authorize).toBe('Autorizar a IA');
    expect(strings.ai.settings.revokeTitle).toBe('Revogar o uso de IA?');
    expect(strings.ai.settings.revokeBody).toBe(
      'Os recursos ✦ ficam desativados até você autorizar de novo.',
    );
    expect(strings.ai.settings.revokeConfirm).toBe('Revogar');
    expect(strings.ai.providers).toEqual({
      groq: 'Groq API',
      openrouter: 'OpenRouter',
      'ollama-local': 'Ollama (local)',
      fake: 'Teste (fake)',
    });
  });
});

describe('share strings', () => {
  it('exist as the `share` resource with non-empty steps and status blocks', () => {
    expect(ptBR.share).toBeDefined();
    for (const block of ['steps', 'status'] as const) {
      const entries = leaves(ptBR.share[block], `share.${block}`);
      expect(entries.length, `share.${block} has no string`).toBeGreaterThan(0);
      for (const [path, value] of entries) {
        expect(value.trim().length, `empty string at ${path}`).toBeGreaterThan(0);
      }
    }
  });

  it('carry the Sketch 009 copy of the entry, the steps, the three modes and the revoke confirm', () => {
    expect(ptBR.share.entry).toBe('Compartilhar seleção');
    expect(ptBR.share.entryHint).toBe('Só o que você escolher, por um link temporário.');
    expect(ptBR.share.sheetTitle).toBe('Compartilhar com o terapeuta');
    expect(ptBR.share.steps.select).toBe('1 Selecionar');
    expect(ptBR.share.steps.preview).toBe('2 Prévia e link');
    expect(ptBR.share.modeLegend).toBe('Validade do link');
    expect(ptBR.share.modeHours24).toBe('Expira 24h');
    expect(ptBR.share.modeSingle).toBe('1 leitura');
    expect(ptBR.share.modeText).toBe('Só texto');
    expect(ptBR.share.copy).toBe('Copiar');
    expect(ptBR.share.copied).toBe('✓ Copiado');
    expect(ptBR.share.linkCopied).toContain('✓ Link copiado!');
    expect(ptBR.share.revoke).toBe('Revogar link');
    expect(ptBR.share.revokeTitle).toBe('Revogar este link?');
    expect(ptBR.share.status.nothingSelected).toBe('Escolha ao menos uma nota para ver a prévia.');
  });

  it('name everything that never enters a share (D-01)', () => {
    const never = ptBR.share.neverEnters;
    for (const word of [
      'texto bruto',
      'texto original',
      'áudios',
      'rascunhos',
      'perguntas da IA',
    ]) {
      expect(never).toContain(word);
    }
  });

  it('carry the one/other plural pairs of the counter, the commitments row and the byline', () => {
    expect(ptBR.share.countOne).toContain('{n} selecionada');
    expect(ptBR.share.countOther).toContain('{n} selecionadas');
    expect(ptBR.share.includeCommitmentsOne).toContain('(1)');
    expect(ptBR.share.includeCommitmentsOther).toContain('({n})');
    expect(ptBR.share.bylineOne).toContain('{n} nota');
    expect(ptBR.share.bylineOther).toContain('{n} notas');
    expect(ptBR.share.anonymous).toBe('Anônimo');
    expect(ptBR.share.docTitle).toBe('Resumo para a sessão');
  });

  it('say that `Só texto` copies locally and creates no link (D-03)', () => {
    expect(ptBR.share.modeHintText).toContain('Nenhum link é criado no servidor');
    expect(ptBR.share.textCopied).toContain('Nenhum link foi criado no servidor');
    expect(ptBR.share.copyText).toBe('Copiar texto do resumo');
  });
});

describe('privacy strings', () => {
  it('exist as the `privacy` resource with non-empty processors, terms and status blocks', () => {
    expect(ptBR.privacy).toBeDefined();
    for (const block of ['processors', 'terms', 'status'] as const) {
      const entries = leaves(ptBR.privacy[block], `privacy.${block}`);
      expect(entries.length, `privacy.${block} has no string`).toBeGreaterThan(0);
      for (const [path, value] of entries) {
        expect(value.trim().length, `empty string at ${path}`).toBeGreaterThan(0);
      }
    }
  });

  it('carry the card title, the two exports and the typed erase word of D-05 / D-06', () => {
    expect(ptBR.privacy.title).toBe('Privacidade e dados');
    expect(ptBR.privacy.linksTitle).toBe('Links compartilhados ativos');
    expect(ptBR.privacy.exportTitle).toBe('Exportar dados');
    expect(ptBR.privacy.exportJson).toBe('Exportar JSON');
    expect(ptBR.privacy.exportMarkdown).toBe('Exportar Markdown');
    expect(ptBR.privacy.eraseOpen).toBe('Apagar todos os meus dados');
    expect(ptBR.privacy.eraseDialogTitle).toBe('Apagar todos os meus dados?');
    expect(ptBR.privacy.eraseFieldLabel).toBe('Digite APAGAR para confirmar');
    expect(ptBR.privacy.eraseWord).toBe('APAGAR');
    expect(ptBR.privacy.eraseKeeps).toBe('Fica: seu login e suas passkeys.');
  });

  it('name the three processors in order and link the three real ones to their privacy policies (PRV-04)', () => {
    expect(ptBR.privacy.processors.storage).toBe('1. Armazenamento');
    expect(ptBR.privacy.processors.stt).toBe('2. Transcrição de voz');
    expect(ptBR.privacy.processors.ai).toBe('3. Inteligência artificial');
    expect(ptBR.privacy.terms.groq).toBe('https://groq.com/privacy-policy/');
    expect(ptBR.privacy.terms.openrouter).toBe('https://openrouter.ai/privacy');
    expect(ptBR.privacy.terms.openai).toBe('https://openai.com/policies/privacy-policy/');
    expect(ptBR.privacy.processors.privacyLink).toContain('{provider}');
    expect(ptBR.privacy.processors.sttBody).toContain('{provider} · {model}');
    expect(ptBR.privacy.processors.localNoLink).toContain('Nada sai do servidor');
  });

  it('carry the audio notice plural pair and the link validity lines', () => {
    expect(ptBR.privacy.audioNoticeOne).toContain('1 áudio guardado');
    expect(ptBR.privacy.audioNotice).toContain('{n} áudios guardados');
    expect(ptBR.privacy.audioNotice).toContain('não entram no pacote de texto');
    expect(ptBR.privacy.linkModeHours24).toContain('{date}');
    expect(ptBR.privacy.linkModeSingle).toContain('ainda não aberto');
    expect(ptBR.privacy.linkModeSingleOpen).toContain('{date}');
    expect(ptBR.privacy.revoke).toBe('Revogar');
  });
});

describe('settings strings', () => {
  it('no longer carry the Phase 1 privacy placeholder: the card heading is privacy.title', () => {
    // Every privacy string now lives in the `privacy` resource; `settings` keeps none of it
    expect(Object.keys(ptBR.settings).filter((key) => /^privacy/.test(key))).toEqual([]);
    expect(strings.privacy.title).toBe('Privacidade e dados');
  });
});
