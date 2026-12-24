/** Inbox: composer, cards, sync chips, the empty state and the search / tag filter bar. */
const inbox = {
  prompt: 'O que passou pela cabeça agora?',
  composerLabel: 'Texto da nota',
  save: 'Salvar nota',
  saving: 'Salvando…',
  write: 'Escrever',
  voice: 'Falar nota',
  chipVoice: 'voz',
  listLabel: 'Anotações',
  chipParaLevar: 'Para levar',
  chipLocal: 'no celular',
  chipSyncing: 'sincronizando…',
  emptyTitle: 'Nada por aqui ainda',
  emptyBody: 'Quando um pensamento passar, escreva aqui. Ele fica guardado com a data de hoje.',
  expand: 'Mostrar a nota inteira',
  collapse: 'Recolher a nota',
  // Phase 3 (D-07): search bar + tag chips and the "no results" empty state
  searchLabel: 'Buscar nas notas',
  searchPlaceholder: 'Buscar nas notas…',
  filterLabel: 'Filtrar por tag',
  clearFilter: 'Limpar',
  noResultsTitle: 'Nada por aqui',
  noResultsBody: 'Nenhuma nota combina com a busca.',
} as const;

export default inbox;
