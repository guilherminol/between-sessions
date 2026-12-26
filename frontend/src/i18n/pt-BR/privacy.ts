/**
 * Phase 5 · Privacidade e dados (plan 05-03): the Ajustes card (C11: active links with revoke,
 * the two exports, the transparency row, Apagar tudo), the transparency drawer of the three real
 * processors (C12) and the erase dialog that requires typing APAGAR (C13). Copy is the
 * Copywriting Contract of 05-UI-SPEC.md, verbatim. `›` lives inside these literals.
 */
const privacy = {
  title: 'Privacidade e dados',
  // Links compartilhados ativos
  linksTitle: 'Links compartilhados ativos',
  linksEmpty: 'Nenhum link ativo. Crie um em Sessões › Pauta › Compartilhar seleção.',
  /** A 24 h link shows no read count: the phase stores none. */
  linkModeHours24: 'Expira em {date}',
  linkModeSingle: '1 leitura · ainda não aberto',
  linkModeSingleOpen: '1 leitura · aberto em {date}',
  revoke: 'Revogar',
  revokeTitle: 'Revogar este link?',
  revokeBody: 'Quem tentar abrir verá apenas "Link revogado".',
  revokeConfirm: 'Revogar',
  revokedBadge: 'Revogado',
  revokedOn: 'Revogado em {date}',
  // Exportar dados (PRV-01, D-05: text only, no audio)
  exportTitle: 'Exportar dados',
  exportHint:
    'Notas, textos brutos e originais, tags, conexões, sessões, combinados e consentimento. Sem senhas nem chaves.',
  exportJson: 'Exportar JSON',
  exportMarkdown: 'Exportar Markdown',
  audioNotice: 'Você tem {n} áudios guardados. Arquivos de áudio não entram no pacote de texto.',
  audioNoticeOne: 'Você tem 1 áudio guardado. Arquivos de áudio não entram no pacote de texto.',
  // Transparência (PRV-04, D-07)
  transparencyTitle: 'Transparência',
  transparencyHint: 'Quem processa seus dados, o que fica aqui e o que sai.',
  openTransparency: 'Quem processa seus dados',
  processors: {
    storage: '1. Armazenamento',
    stt: '2. Transcrição de voz',
    ai: '3. Inteligência artificial',
    storageBody:
      'Notas, textos, links e rascunhos ficam no seu servidor (VPS), num banco criptografado (SQLCipher). Áudios guardados são cifrados no disco em /data/audio.',
    storageRetention: 'Retenção: até você apagar (Ajustes › Privacidade e dados).',
    sttBody:
      '{provider} · {model}. O áudio sai só quando você dita; o texto volta e o áudio é apagado (padrão).',
    aiBody:
      '{provider} · {model}. Só roda quando você toca ✦, com o texto das notas envolvidas. O consentimento fica em Ajustes › IA.',
    retentionZdr: 'Retenção: sem retenção (ZDR) na conta; nada é usado para treinar.',
    retentionLocal: 'Retenção: nada sai do servidor.',
    localNoLink: 'Nada sai do servidor: não há política externa para consultar.',
    privacyLink: 'Política de privacidade da {provider}',
    drawerHint:
      'Os links compartilhados só levam o que você selecionou, e expiram ou são revogados por você.',
  },
  /** Official privacy pages by provider code (the three real external processors; verified 2026-12-26). */
  terms: {
    groq: 'https://groq.com/privacy-policy/',
    openrouter: 'https://openrouter.ai/privacy',
    openai: 'https://openai.com/policies/privacy-policy/',
  },
  // Apagar tudo (PRV-02, D-06: keeps the account and the passkeys)
  eraseTitle: 'Apagar tudo',
  eraseHint: 'Remove tudo, menos seu login e suas passkeys.',
  eraseOpen: 'Apagar todos os meus dados',
  eraseDialogTitle: 'Apagar todos os meus dados?',
  eraseDialogBody:
    'Remove notas, textos brutos e originais, tags, conexões, sessões, combinados, links compartilhados, áudios guardados, o consentimento de IA e os rascunhos deste celular.',
  eraseCounts: 'Agora: {notes} notas, {audio} áudios, {links} links ativos.',
  eraseKeeps: 'Fica: seu login e suas passkeys.',
  eraseNoUndo: 'Não dá para desfazer.',
  eraseFieldLabel: 'Digite APAGAR para confirmar',
  /** The exact word the dialog requires (the server checks the same word: 422 `confirm_mismatch`). */
  eraseWord: 'APAGAR',
  eraseConfirm: 'Apagar tudo',
  eraseBusy: 'Apagando…',
  eraseError: 'Não foi possível apagar agora. Nada mudou. Tente de novo.',
  eraseDone: 'Dados apagados em {date}. Sua conta e suas passkeys continuam.',
  // Status messages (C14)
  status: {
    loadError: 'Não foi possível carregar agora. Tente de novo.',
    exportError: 'Não foi possível preparar o arquivo. Tente de novo.',
    revokeError: 'Não foi possível revogar. Tente de novo.',
  },
} as const;

export default privacy;
