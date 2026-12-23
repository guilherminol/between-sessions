/** Ajustes tab. */
const settings = {
  title: 'Ajustes',
  lede: 'Acesso, aparência e privacidade deste caderno.',
  privacyTitle: 'Privacidade',
  privacyNote: 'Exportar, apagar e ver para onde vai cada dado chegam em uma próxima fase.',
  passkeyAddedOn: 'Adicionada em {date}',
  appearance: {
    title: 'Aparência',
    label: 'Aparência do caderno',
    auto: 'Automático',
    light: 'Claro',
    dark: 'Escuro',
    nowLight: 'claro',
    nowDark: 'escuro',
    autoHint: 'Automático segue a aparência do sistema. Agora: {theme}.',
    lightHint: 'Tema claro sempre, mesmo com o sistema em escuro.',
    darkHint: 'Tema escuro sempre, mesmo com o sistema em claro.',
  },
} as const;

export default settings;
