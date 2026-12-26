/**
 * Phase 5 · Compartilhamento seletivo (plan 05-03): the Pauta entry (C1), the share sheet and its
 * two steps (C2–C9: selection, preview, `✦ Sintetizar abertura`, the three modes, the link box,
 * copy and revoke). Copy is the Copywriting Contract of 05-UI-SPEC.md, verbatim. `✦`, `›` and `‹`
 * live inside these literals, never in JSX text.
 */
const share = {
  // Entry (Sessões › Pauta)
  entry: 'Compartilhar seleção',
  entryHint: 'Só o que você escolher, por um link temporário.',
  // Sheet shell
  sheetTitle: 'Compartilhar com o terapeuta',
  previewTitle: 'Prévia e link',
  privatePill: 'Privado por padrão',
  steps: { select: '1 Selecionar', preview: '2 Prévia e link' },
  back: '‹ Voltar',
  // Step 1 · selection
  countOne: '{n} selecionada · o restante fica só com você',
  countOther: '{n} selecionadas · o restante fica só com você',
  agendaTitle: 'Pauta atual',
  otherTitle: 'Outras notas do caderno',
  searchLabel: 'Buscar no caderno',
  searchPlaceholder: 'Buscar por título ou trecho…',
  searchNone: 'Nenhuma nota encontrada.',
  alreadyAgenda: 'já na pauta',
  commitmentsTitle: 'Combinados',
  includeCommitmentsOne: 'Incluir o combinado da última sessão (1)',
  includeCommitmentsOther: 'Incluir os combinados da última sessão ({n})',
  includeCommitmentsHint: 'Opcional · desmarcado por padrão',
  neverEnters:
    'Nunca entram: texto bruto, texto original, áudios, rascunhos offline e perguntas da IA.',
  toPreview: 'Ver prévia',
  // Step 2 · preview (the therapist's card)
  previewLabel: 'O que o terapeuta vai ler (~1 min)',
  editSelection: 'Editar seleção',
  previewAria: 'Prévia do resumo',
  eyebrow: 'Resumo pré-sessão · {date}',
  docTitle: 'Resumo para a sessão',
  anonymous: 'Anônimo',
  bylineOne: 'De {name} · {n} nota',
  bylineOther: 'De {name} · {n} notas',
  introLabel: 'Nota de abertura (opcional, editável)',
  introPlaceholder: 'Nota de abertura (opcional)…',
  commitmentsHeading: 'Combinados da semana',
  // Opening (`✦ Sintetizar abertura`, on demand)
  opening: '✦ Sintetizar abertura',
  openingBusy: 'Sintetizando…',
  openingHint:
    '2–3 linhas em primeira pessoa, só com o que você selecionou. Você pode editar ou apagar.',
  // Modes (the validity radiogroup of Sketch 005)
  modeLegend: 'Validade do link',
  modeHours24: 'Expira 24h',
  modeSingle: '1 leitura',
  modeText: 'Só texto',
  modeHintHours24:
    'O link funciona por 24 horas, sem login, e pode ser revogado a qualquer momento.',
  modeHintSingle: 'O link abre uma única vez e para de funcionar depois.',
  modeHintText: 'Copia o texto do resumo. Nenhum link é criado no servidor.',
  // Alias (anonymous by default)
  labelField: 'Apelido ou título (opcional)',
  labelHint: 'Fica anônimo se deixar vazio.',
  labelPlaceholder: 'Ex.: primeiro nome',
  // Create
  create: 'Criar link temporário',
  creating: 'Criando link…',
  createHint: 'Snapshot congelado agora: editar ou apagar uma nota depois não muda este link.',
  // `Só texto`: local copy, no link
  copyText: 'Copiar texto do resumo',
  textCopied: '✓ Texto copiado! Nenhum link foi criado no servidor.',
  textHint: 'O texto formatado vai para a área de transferência. Nada é guardado.',
  // Link box
  linkRegion: 'Link temporário',
  linkActive: 'Link temporário ativo',
  expiresAt: 'expira em {date}',
  expiresAfterRead: 'expira após 1 leitura',
  copy: 'Copiar',
  copied: '✓ Copiado',
  linkCopied: '✓ Link copiado! Cole no WhatsApp ou no e-mail.',
  linkMeta: 'Toque para copiar e colar no WhatsApp',
  // Revoke (visually separated, asks first)
  revoke: 'Revogar link',
  revokeTitle: 'Revogar este link?',
  revokeBody: 'Quem tentar abrir verá apenas "Link revogado". Não dá para desfazer.',
  revokeConfirm: 'Revogar link',
  revoked: 'Link revogado. Quem tentar abrir verá apenas "Link revogado".',
  createNew: 'Criar novo link',
  // Status messages (C14)
  status: {
    loadError: 'Não foi possível carregar agora. Tente de novo.',
    createError: 'Não foi possível criar o link. Tente de novo.',
    copyError: 'Não foi possível copiar. Segure o link acima para copiar.',
    revokeError: 'Não foi possível revogar. Tente de novo.',
    tooMany: 'Você já tem links demais ativos. Revogue um nos Ajustes.',
    nothingSelected: 'Escolha ao menos uma nota para ver a prévia.',
  },
} as const;

export default share;
