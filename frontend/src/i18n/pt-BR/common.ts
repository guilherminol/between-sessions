/** Shared copy: app name, error states, generic actions. */
const common = {
  appName: 'Entre Sessões',
  loading: 'Carregando…',
  retry: 'Tentar de novo',
  cancel: 'Cancelar',
  confirm: 'Confirmar',
  errors: {
    network:
      'Sem conexão. Sua nota está segura no celular e sincroniza sozinha quando a internet voltar.',
    generic: 'Algo deu errado.',
  },
} as const;

export default common;
