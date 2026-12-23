# Contraste WCAG AA — Sketch 006 (temas escuros quentes)

Gerado por `contrast-check.mjs` (razão de contraste WCAG 2.1). Texto exige ≥ 4,5:1 (1.4.3); componentes e estados ≥ 3:1 (1.4.11); camadas e bordas decorativas são informativas (sem mínimo).

Resultado dos **3 temas escuros**: todos os pares obrigatórios passam.

Referência **Claro atual** (tokens do app, sem alteração): 1 par(is) fora do mínimo, ver linha ✗ (tokens warning/success são reservados e não aparecem no app hoje).

## Claro atual (Sketch 001 D)

| Par | Onde | Tipo | Mínimo | Razão | |
|---|---|---|---|---|---|
| `text` sobre `bg` | texto sobre o fundo (revisão, composer) | text | 4,50:1 | 14,38:1 | ✓ |
| `text` sobre `surface` | texto sobre cards e sheet | text | 4,50:1 | 15,54:1 | ✓ |
| `text` sobre `surface-subtle` | texto sobre pills e campos de fundo sutil | text | 4,50:1 | 13,08:1 | ✓ |
| `text-muted` sobre `bg` | texto secundário no fundo (botão secundário, data) | text | 4,50:1 | 5,20:1 | ✓ |
| `text-muted` sobre `surface` | texto secundário em cards (corpo, nota, subtítulo) | text | 4,50:1 | 5,62:1 | ✓ |
| `text-muted` sobre `surface-subtle` | "Salvo no celular", transcrição bruta, timer | text | 4,50:1 | 4,73:1 | ✓ |
| `primary-text` sobre `surface` | botões de texto, selo, rótulo em maiúsculas | text | 4,50:1 | 7,75:1 | ✓ |
| `primary-text` sobre `primary-soft` | chips ativos, aba ativa, selo do provedor | text | 4,50:1 | 6,66:1 | ✓ |
| `primary-text` sobre `bg` | segmento "Aparência" selecionado (fundo bg) | text | 4,50:1 | 7,17:1 | ✓ |
| `secondary-text` sobre `secondary-soft` | chip "Para levar" e tags de emoção/gatilho | text | 4,50:1 | 5,87:1 | ✓ |
| `secondary-text` sobre `surface` | aviso positivo (senha alterada) | text | 4,50:1 | 6,63:1 | ✓ |
| `danger` sobre `surface` | "Remover", "Encerrar todas as sessões" | text | 4,50:1 | 5,49:1 | ✓ |
| `danger` sobre `bg` | botão de perigo sobre o fundo | text | 4,50:1 | 5,08:1 | ✓ |
| `danger` sobre `danger-soft` | aviso de erro sobre fundo de perigo | text | 4,50:1 | 4,61:1 | ✓ |
| `warning` sobre `surface` | aviso de atenção (token reservado, não usado no app hoje) | text | 4,50:1 | 3,97:1 | ✗ |
| `success` sobre `surface` | mensagem de sucesso (token reservado, não usado no app hoje) | text | 4,50:1 | 6,05:1 | ✓ |
| `on-primary` sobre `primary` | texto do botão primário ("Falar nota", "Salvar na pauta") | text | 4,50:1 | 6,05:1 | ✓ |
| `on-primary` sobre `primary-hover` | texto do botão primário no hover | text | 4,50:1 | 8,04:1 | ✓ |
| `primary` sobre `surface` | barras da onda, foco, trilha do switch ligado (componente) | ui | 3,00:1 | 6,05:1 | ✓ |
| `primary` sobre `bg` | foco e detalhes sobre o fundo (componente) | ui | 3,00:1 | 5,60:1 | ✓ |
| `danger` sobre `surface` | ponto "gravando" (componente) | ui | 3,00:1 | 5,49:1 | ✓ |
| `border-strong` sobre `surface` | borda de campos de texto, chips, switch desligado (componente) | ui | 3,00:1 | 3,69:1 | ✓ |
| `border-strong` sobre `bg` | borda de campos sobre o fundo (componente) | ui | 3,00:1 | 3,42:1 | ✓ |
| `primary-soft` sobre `surface` | fundo do chip/aba ativa (decorativo; estado lido pelo texto ≥ 4,5:1 + ✓) | info | — | 1,16:1 | ✓ |
| `secondary-soft` sobre `surface` | fundo do chip "Para levar"/tags (decorativo; texto ≥ 4,5:1) | info | — | 1,13:1 | ✓ |
| `surface` sobre `bg` | card contra o fundo (camada) | layer | — | 1,08:1 | ✓ |
| `surface-subtle` sobre `surface` | pill/bruto contra o card (camada) | layer | — | 1,19:1 | ✓ |
| `card-border` sobre `surface` | contorno decorativo dos cards (transparente na Variante B) (informativo) | info | — | 1,33:1 | ✓ |

## Variante A — Café (espresso profundo, superfícies planas)

| Par | Onde | Tipo | Mínimo | Razão | |
|---|---|---|---|---|---|
| `text` sobre `bg` | texto sobre o fundo (revisão, composer) | text | 4,50:1 | 15,31:1 | ✓ |
| `text` sobre `surface` | texto sobre cards e sheet | text | 4,50:1 | 14,02:1 | ✓ |
| `text` sobre `surface-subtle` | texto sobre pills e campos de fundo sutil | text | 4,50:1 | 12,50:1 | ✓ |
| `text-muted` sobre `bg` | texto secundário no fundo (botão secundário, data) | text | 4,50:1 | 8,08:1 | ✓ |
| `text-muted` sobre `surface` | texto secundário em cards (corpo, nota, subtítulo) | text | 4,50:1 | 7,39:1 | ✓ |
| `text-muted` sobre `surface-subtle` | "Salvo no celular", transcrição bruta, timer | text | 4,50:1 | 6,59:1 | ✓ |
| `primary-text` sobre `surface` | botões de texto, selo, rótulo em maiúsculas | text | 4,50:1 | 9,19:1 | ✓ |
| `primary-text` sobre `primary-soft` | chips ativos, aba ativa, selo do provedor | text | 4,50:1 | 7,43:1 | ✓ |
| `primary-text` sobre `bg` | segmento "Aparência" selecionado (fundo bg) | text | 4,50:1 | 10,05:1 | ✓ |
| `secondary-text` sobre `secondary-soft` | chip "Para levar" e tags de emoção/gatilho | text | 4,50:1 | 7,76:1 | ✓ |
| `secondary-text` sobre `surface` | aviso positivo (senha alterada) | text | 4,50:1 | 9,96:1 | ✓ |
| `danger` sobre `surface` | "Remover", "Encerrar todas as sessões" | text | 4,50:1 | 7,56:1 | ✓ |
| `danger` sobre `bg` | botão de perigo sobre o fundo | text | 4,50:1 | 8,26:1 | ✓ |
| `danger` sobre `danger-soft` | aviso de erro sobre fundo de perigo | text | 4,50:1 | 6,40:1 | ✓ |
| `warning` sobre `surface` | aviso de atenção (token reservado, não usado no app hoje) | text | 4,50:1 | 8,15:1 | ✓ |
| `success` sobre `surface` | mensagem de sucesso (token reservado, não usado no app hoje) | text | 4,50:1 | 8,70:1 | ✓ |
| `on-primary` sobre `primary` | texto do botão primário ("Falar nota", "Salvar na pauta") | text | 4,50:1 | 6,41:1 | ✓ |
| `on-primary` sobre `primary-hover` | texto do botão primário no hover | text | 4,50:1 | 7,64:1 | ✓ |
| `primary` sobre `surface` | barras da onda, foco, trilha do switch ligado (componente) | ui | 3,00:1 | 5,86:1 | ✓ |
| `primary` sobre `bg` | foco e detalhes sobre o fundo (componente) | ui | 3,00:1 | 6,41:1 | ✓ |
| `danger` sobre `surface` | ponto "gravando" (componente) | ui | 3,00:1 | 7,56:1 | ✓ |
| `border-strong` sobre `surface` | borda de campos de texto, chips, switch desligado (componente) | ui | 3,00:1 | 3,18:1 | ✓ |
| `border-strong` sobre `bg` | borda de campos sobre o fundo (componente) | ui | 3,00:1 | 3,48:1 | ✓ |
| `primary-soft` sobre `surface` | fundo do chip/aba ativa (decorativo; estado lido pelo texto ≥ 4,5:1 + ✓) | info | — | 1,24:1 | ✓ |
| `secondary-soft` sobre `surface` | fundo do chip "Para levar"/tags (decorativo; texto ≥ 4,5:1) | info | — | 1,28:1 | ✓ |
| `surface` sobre `bg` | card contra o fundo (camada) | layer | — | 1,09:1 | ✓ |
| `surface-subtle` sobre `surface` | pill/bruto contra o card (camada) | layer | — | 1,12:1 | ✓ |
| `card-border` sobre `surface` | contorno decorativo dos cards (transparente na Variante B) (informativo) | info | — | 1,28:1 | ✓ |

## Variante B — Casca & Sálvia (grafite quente em camadas)

| Par | Onde | Tipo | Mínimo | Razão | |
|---|---|---|---|---|---|
| `text` sobre `bg` | texto sobre o fundo (revisão, composer) | text | 4,50:1 | 14,86:1 | ✓ |
| `text` sobre `surface` | texto sobre cards e sheet | text | 4,50:1 | 12,58:1 | ✓ |
| `text` sobre `surface-subtle` | texto sobre pills e campos de fundo sutil | text | 4,50:1 | 10,63:1 | ✓ |
| `text-muted` sobre `bg` | texto secundário no fundo (botão secundário, data) | text | 4,50:1 | 8,14:1 | ✓ |
| `text-muted` sobre `surface` | texto secundário em cards (corpo, nota, subtítulo) | text | 4,50:1 | 6,89:1 | ✓ |
| `text-muted` sobre `surface-subtle` | "Salvo no celular", transcrição bruta, timer | text | 4,50:1 | 5,82:1 | ✓ |
| `primary-text` sobre `surface` | botões de texto, selo, rótulo em maiúsculas | text | 4,50:1 | 8,45:1 | ✓ |
| `primary-text` sobre `primary-soft` | chips ativos, aba ativa, selo do provedor | text | 4,50:1 | 7,46:1 | ✓ |
| `primary-text` sobre `bg` | segmento "Aparência" selecionado (fundo bg) | text | 4,50:1 | 9,98:1 | ✓ |
| `secondary-text` sobre `secondary-soft` | chip "Para levar" e tags de emoção/gatilho | text | 4,50:1 | 7,52:1 | ✓ |
| `secondary-text` sobre `surface` | aviso positivo (senha alterada) | text | 4,50:1 | 9,17:1 | ✓ |
| `danger` sobre `surface` | "Remover", "Encerrar todas as sessões" | text | 4,50:1 | 6,57:1 | ✓ |
| `danger` sobre `bg` | botão de perigo sobre o fundo | text | 4,50:1 | 7,76:1 | ✓ |
| `danger` sobre `danger-soft` | aviso de erro sobre fundo de perigo | text | 4,50:1 | 6,02:1 | ✓ |
| `warning` sobre `surface` | aviso de atenção (token reservado, não usado no app hoje) | text | 4,50:1 | 7,16:1 | ✓ |
| `success` sobre `surface` | mensagem de sucesso (token reservado, não usado no app hoje) | text | 4,50:1 | 8,00:1 | ✓ |
| `on-primary` sobre `primary` | texto do botão primário ("Falar nota", "Salvar na pauta") | text | 4,50:1 | 6,56:1 | ✓ |
| `on-primary` sobre `primary-hover` | texto do botão primário no hover | text | 4,50:1 | 7,83:1 | ✓ |
| `primary` sobre `surface` | barras da onda, foco, trilha do switch ligado (componente) | ui | 3,00:1 | 5,56:1 | ✓ |
| `primary` sobre `bg` | foco e detalhes sobre o fundo (componente) | ui | 3,00:1 | 6,56:1 | ✓ |
| `danger` sobre `surface` | ponto "gravando" (componente) | ui | 3,00:1 | 6,57:1 | ✓ |
| `border-strong` sobre `surface` | borda de campos de texto, chips, switch desligado (componente) | ui | 3,00:1 | 3,29:1 | ✓ |
| `border-strong` sobre `bg` | borda de campos sobre o fundo (componente) | ui | 3,00:1 | 3,89:1 | ✓ |
| `primary-soft` sobre `surface` | fundo do chip/aba ativa (decorativo; estado lido pelo texto ≥ 4,5:1 + ✓) | info | — | 1,13:1 | ✓ |
| `secondary-soft` sobre `surface` | fundo do chip "Para levar"/tags (decorativo; texto ≥ 4,5:1) | info | — | 1,22:1 | ✓ |
| `surface` sobre `bg` | card contra o fundo (camada) | layer | — | 1,18:1 | ✓ |
| `surface-subtle` sobre `surface` | pill/bruto contra o card (camada) | layer | — | 1,18:1 | ✓ |
| `card-border` sobre `surface` | contorno decorativo dos cards (transparente na Variante B) (informativo) | info | — | 1,44:1 | ✓ |

## Variante C — Cacau (castanho saturado, acento âmbar)

| Par | Onde | Tipo | Mínimo | Razão | |
|---|---|---|---|---|---|
| `text` sobre `bg` | texto sobre o fundo (revisão, composer) | text | 4,50:1 | 15,04:1 | ✓ |
| `text` sobre `surface` | texto sobre cards e sheet | text | 4,50:1 | 13,16:1 | ✓ |
| `text` sobre `surface-subtle` | texto sobre pills e campos de fundo sutil | text | 4,50:1 | 11,49:1 | ✓ |
| `text-muted` sobre `bg` | texto secundário no fundo (botão secundário, data) | text | 4,50:1 | 8,13:1 | ✓ |
| `text-muted` sobre `surface` | texto secundário em cards (corpo, nota, subtítulo) | text | 4,50:1 | 7,11:1 | ✓ |
| `text-muted` sobre `surface-subtle` | "Salvo no celular", transcrição bruta, timer | text | 4,50:1 | 6,21:1 | ✓ |
| `primary-text` sobre `surface` | botões de texto, selo, rótulo em maiúsculas | text | 4,50:1 | 9,50:1 | ✓ |
| `primary-text` sobre `primary-soft` | chips ativos, aba ativa, selo do provedor | text | 4,50:1 | 7,67:1 | ✓ |
| `primary-text` sobre `bg` | segmento "Aparência" selecionado (fundo bg) | text | 4,50:1 | 10,85:1 | ✓ |
| `secondary-text` sobre `secondary-soft` | chip "Para levar" e tags de emoção/gatilho | text | 4,50:1 | 7,51:1 | ✓ |
| `secondary-text` sobre `surface` | aviso positivo (senha alterada) | text | 4,50:1 | 9,56:1 | ✓ |
| `danger` sobre `surface` | "Remover", "Encerrar todas as sessões" | text | 4,50:1 | 7,16:1 | ✓ |
| `danger` sobre `bg` | botão de perigo sobre o fundo | text | 4,50:1 | 8,18:1 | ✓ |
| `danger` sobre `danger-soft` | aviso de erro sobre fundo de perigo | text | 4,50:1 | 6,33:1 | ✓ |
| `warning` sobre `surface` | aviso de atenção (token reservado, não usado no app hoje) | text | 4,50:1 | 8,42:1 | ✓ |
| `success` sobre `surface` | mensagem de sucesso (token reservado, não usado no app hoje) | text | 4,50:1 | 8,34:1 | ✓ |
| `on-primary` sobre `primary` | texto do botão primário ("Falar nota", "Salvar na pauta") | text | 4,50:1 | 8,26:1 | ✓ |
| `on-primary` sobre `primary-hover` | texto do botão primário no hover | text | 4,50:1 | 9,62:1 | ✓ |
| `primary` sobre `surface` | barras da onda, foco, trilha do switch ligado (componente) | ui | 3,00:1 | 7,23:1 | ✓ |
| `primary` sobre `bg` | foco e detalhes sobre o fundo (componente) | ui | 3,00:1 | 8,26:1 | ✓ |
| `danger` sobre `surface` | ponto "gravando" (componente) | ui | 3,00:1 | 7,16:1 | ✓ |
| `border-strong` sobre `surface` | borda de campos de texto, chips, switch desligado (componente) | ui | 3,00:1 | 3,21:1 | ✓ |
| `border-strong` sobre `bg` | borda de campos sobre o fundo (componente) | ui | 3,00:1 | 3,67:1 | ✓ |
| `primary-soft` sobre `surface` | fundo do chip/aba ativa (decorativo; estado lido pelo texto ≥ 4,5:1 + ✓) | info | — | 1,24:1 | ✓ |
| `secondary-soft` sobre `surface` | fundo do chip "Para levar"/tags (decorativo; texto ≥ 4,5:1) | info | — | 1,27:1 | ✓ |
| `surface` sobre `bg` | card contra o fundo (camada) | layer | — | 1,14:1 | ✓ |
| `surface-subtle` sobre `surface` | pill/bruto contra o card (camada) | layer | — | 1,15:1 | ✓ |
| `card-border` sobre `surface` | contorno decorativo dos cards (transparente na Variante B) (informativo) | info | — | 1,40:1 | ✓ |

