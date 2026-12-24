/**
 * Phase 4 · IA Contida (plan 04-02): the consent gate (C1), the AI status messages (C12), the
 * crisis block (C9) and the Ajustes › IA card (C2). Copy is the Copywriting Contract of
 * 04-UI-SPEC.md, verbatim. `✦` and `›` live inside these literals, never in JSX text.
 */
const ai = {
  consent: {
    eyebrow: 'Uso de inteligência artificial',
    title: 'Antes de usar a IA',
    sendTitle: 'O que é enviado.',
    sendBody: 'Só o texto da nota que você escolher — nada mais sai do seu diário.',
    whoTitle: 'Para quem.',
    whoBodyExternal:
      '{provider}, API externa sem retenção de dados. Você pode trocar o provedor nos Ajustes.',
    whoBodyLocal: '{provider}, rodando no seu próprio servidor. Nada sai daqui.',
    neverTitle: 'O que nunca acontece.',
    neverBody:
      'A IA não aconselha, não diagnostica e não fala sem você pedir. Ela organiza, sugere e faz perguntas.',
    legal:
      'Consentimento específico e destacado para tratar dado sensível de saúde (LGPD, art. 11). Você pode revogar quando quiser em Ajustes › IA.',
    accept: 'Entendi e autorizo',
    decline: 'Agora não',
    saving: 'Registrando…',
    error: 'Não foi possível registrar. Tente de novo.',
  },
  status: {
    refused: 'A resposta veio fora do combinado e não foi mostrada. Tente de novo.',
    error: 'Não foi possível concluir agora. Tente de novo.',
    consentRequired: 'Autorize o uso de IA em Ajustes › IA para usar este recurso.',
  },
  crisis: {
    title: 'Um apoio agora',
    lead: 'Se você está pensando em se machucar, há gente disponível para conversar agora, de graça e em sigilo:',
    phone: 'CVV · ligue 188',
    /** The real link of the crisis block (the number is locale data, kept next to its label). */
    phoneHref: 'tel:188',
    phoneHint: '(24 horas, todos os dias).',
    therapist:
      'Fale também com seu terapeuta ou com alguém de confiança. Este recurso não oferece aconselhamento.',
  },
  settings: {
    title: 'Inteligência artificial',
    providerLabel: 'Provedor de IA',
    sttLabel: 'Transcrição de voz',
    badgeExternalZdr: 'API externa · sem retenção (ZDR)',
    badgeExternal: 'API externa',
    badgeLocal: 'Local · nada sai do servidor',
    consentLabel: 'Consentimento',
    consentGiven: 'Autorizado em {date}',
    consentRevoked: 'Revogado em {date}',
    consentNone: 'Ainda não autorizado',
    hint: 'A IA só roda quando você pede: organizar texto, sugerir tags e conexões, agrupar a pauta, sintetizar padrões e perguntas reflexivas. Nada é usado para treinar modelos.',
    revoke: 'Revogar consentimento',
    authorize: 'Autorizar a IA',
    revokeTitle: 'Revogar o uso de IA?',
    revokeBody: 'Os recursos ✦ ficam desativados até você autorizar de novo.',
    revokeConfirm: 'Revogar',
  },
  /** LLM provider codes of plan 04-01 (`LLM_PROVIDER`). */
  providers: {
    groq: 'Groq API',
    openrouter: 'OpenRouter',
    'ollama-local': 'Ollama (local)',
    fake: 'Teste (fake)',
  },
} as const;

export default ai;
