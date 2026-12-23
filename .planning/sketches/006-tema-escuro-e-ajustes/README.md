---
sketch: 006
name: tema-escuro-e-ajustes
question: "Como deve ser o tema escuro próprio (quente) que mantém a identidade do Sketch 001 D, impede a inversão forçada de cores do navegador e dá respiro certo à tela de Ajustes?"
winner: "C"
tags: [tema-escuro, dark-mode, ajustes, espaçamento, color-scheme, mobile-pwa, acessibilidade]
---

# Sketch 006: Tema Escuro Quente & Espaçamento de Ajustes

## Decisão Vencedora
- **Vencedora (2026-12-23, escolha do dono):** **Variante C · Cacau** como tema escuro, com a proposta padrão de **Ajustes** (`Acesso → Aparência → Privacidade`, Privacidade no mesmo estilo de card, subtítulo sob o título e 24 px de respiro entre os cards). Implementada na branch `gsd/phase-02-voice-capture` (`frontend/src/styles/tokens.css`, `frontend/src/lib/appearance.ts`, `frontend/public/theme-init.js`, `frontend/src/features/settings/`).

## Design Question
O dono validou a Fase 1 no celular (`https://sessoes.guilhermino.tech`) e registrou dois pontos visuais: a tela de **Ajustes** ficou apertada (título colado no card Acesso, Privacidade colada em Acesso) e o navegador do celular **inverteu as cores** do tema claro para escuro por conta própria. Decisões do dono: corrigir o espaçamento **só em Ajustes** (Caderno e Sessões ficam como estão) e criar um **tema escuro próprio, quente**, que preserve a identidade editorial calma do Sketch 001 D (papel quente + castanho `#8E5238` + sálvia) e declare `color-scheme` para o navegador não inverter nada.

Este sketch responde: **qual dos três temas escuros quentes encaixa melhor**, e **quanto de respiro Ajustes precisa**.

## How to View
Abrir `.planning/sketches/006-tema-escuro-e-ajustes/index.html` no navegador (ou no preview do chat). Tudo é HTML + CSS + JS puro, sem build.

- Abas do topo: **A · Café**, **B · Casca & Sálvia**, **C · Cacau** (os três temas) e **Ref · Claro atual** (Ajustes hoje vs. proposta, mais Caderno/Voz no claro).
- **Telas**: Ajustes · Caderno · Voz · Todas. Com "Lado a lado: 3 temas" ligado, cada tela aparece nos três temas ao mesmo tempo (3 celulares de 390 px).
- **Tela inteira (sem rolagem interna)**: estica o celular para ver a Ajustes inteira de uma vez.
- Dentro de cada celular: o seletor **Aparência** (Automático / Claro / Escuro), passkeys, senha, sair, chips com ✓, o switch **Guardar áudio**, o timer e os estados Gravando → Transcrevendo → Revisão funcionam de verdade (simulação, sem backend).
- **⚙ Ferramentas do sketch** (canto inferior direito, abre ao clique ou ao passar o mouse): trocar tema/tela, **Anotações** (passar o mouse mostra padding, gap, fonte e cores computadas) e **Contraste AA** (tabela calculada no navegador sobre os tokens realmente aplicados).

## Variants

| | **A · Café** | **B · Casca & Sálvia** | **C · Cacau** |
|---|---|---|---|
| **Clima** | Espresso profundo, cards planos com contorno, terracota claro. O "modo noite" mais próximo do tema claro atual: sóbrio e íntimo. | Grafite quente em **camadas**: cards sem contorno, um tom acima do fundo; a **sálvia** ganha presença (switch ligado, chips) e a terracota fica mais discreta. O mais descansado. | Castanho cacau saturado, superfícies tingidas, acento **âmbar/mel**. O mais "luz de abajur", afetivo; menos sóbrio que A. |
| Fundo `--color-bg` | `#1B1613` | `#1C1B17` | `#231714` |
| Card `--color-surface` | `#251E1A` | `#2A2923` (sem borda) | `#31221C` |
| Fundo sutil (pills, bruto) | `#2F2722` | `#36352D` | `#3E2B24` |
| Texto / secundário | `#F3ECE4` / `#B9AC9E` | `#F1EEE6` / `#B7B2A4` | `#F5EDE3` / `#C0AE9E` |
| Primário (fundo do botão) | `#D08A64` | `#C9956C` | `#E3A75B` |
| Texto sobre primário | `#1B1613` (escuro) | `#1C1B17` (escuro) | `#231714` (escuro) |
| Primário para texto/selo/chip | `#E9B896` | `#E5BE9A` | `#F0C58C` |
| Sálvia (texto) / fundo | `#B5D0BF` / `#283530` | `#BBD3C1` / `#2B3A33` | `#C2D2B2` / `#31392C` |
| Perigo (Remover, Sair) | `#EF9A8C` | `#E89A90` | `#F09C8E` |
| Borda de campos/chips (3:1) | `#7C6A5B` | `#7C7866` | `#8A6D5A` |

Regra comum aos três: em fundo escuro o castanho `#8E5238` do tema claro não tem contraste, então o **primário clareia** e o **botão primário passa a ter texto escuro** (6,4 a 8,3:1) — o mesmo movimento de um botão "claro" no Material/iOS escuro. Nenhum token do tema claro foi alterado.

Os três conjuntos existem também como arquivos de tema prontos para copiar: `../themes/dark-cafe.css`, `../themes/dark-casca-salvia.css`, `../themes/dark-cacau.css` (mesmo formato de `themes/default.css`).

## Espaçamento em Ajustes (proposta única, aplicada nos três temas)

Medido no navegador (`verify.mjs`), tema claro "hoje" vs. proposta:

| Medida | Hoje (VPS) | Proposta |
|---|---|---|
| Título → primeiro card | 0 px | 24 px (mais 8 px de subtítulo "Acesso, aparência e privacidade deste caderno.") |
| Card → card | 0 px | 24 px |
| `Ajustes` (título) | 22 px | 28 px |
| Respiro interno do card | 16 px | 20 px |
| Cabeçalho do card → primeiro bloco | 16 px (com linha em cima) | 20 px (sem linha no primeiro bloco) |
| Linha de passkey | 8 px vert., 36 px de altura | 12 px vert., 48 px de altura, data em linha menor |
| Botões | 40 px, 12 px | 44 px (alvo de toque), 13 px |
| Privacidade | 12×14 px, raio 14 | 20 px, raio 18 (igual aos cards de cima) |

CSS proposto (só Ajustes; `sessions.css` e `inbox.css` não mudam): `.settings { display:flex; flex-direction:column; gap:24px; padding:8px 0 16px }`, `.settings__head { gap:8px }`, `.settings__title { font:600 28px/1.2 serif }`, `.settings__lede { font-size:14px; color:muted }`, `.panel { padding:20px; gap:20px }`, `.panel__block { gap:12px; padding-top:16px }` (primeiro bloco sem borda), `.panel__row { min-height:48px; padding:12px 0 }`, botões `min-height:44px`.

## Seletor Aparência e a inversão forçada do navegador

- **Automático / Claro / Escuro** é um `radiogroup` (controle segmentado) num card próprio, entre Acesso e Privacidade. No sketch ele funciona: muda o tema **daquele celular**; "Automático" segue `prefers-color-scheme` do sistema (mude o tema do SO com a aba aberta para ver).
- Como o app deve impedir a inversão (implementação na fase seguinte, não está neste sketch):
  1. `<meta name="color-scheme" content="light dark">` + `:root { color-scheme: light dark }` — diz ao navegador que a página **tem** tema escuro própria; controles nativos (campos, rolagem, `<select>`) seguem o tema.
  2. Escolha **Claro**: `:root { color-scheme: only light }` — é o opt-out documentado do *Auto Dark Theme* do Chrome para Android ("Apply Dark themes to sites, when possible"), que é o que inverteu as cores do dono. Fonte: Chrome for Developers, "Auto Dark Theme" (`developer.chrome.com/blog/auto-dark-theme`).
  3. Escolha **Escuro** ou Automático em sistema escuro: `:root { color-scheme: dark }` + os tokens do tema escolhido em `@media (prefers-color-scheme: dark)` e/ou `[data-appearance='dark']`.
  4. `<meta name="theme-color">` em duas versões (`media="(prefers-color-scheme: dark)"` com o fundo escuro) para a barra de status do PWA instalado.
- Não verificado aqui: **qual navegador do celular do dono** fez a inversão (Chrome Android? Samsung Internet?) e se ele respeita `only light` — fica para o gate humano, com o celular em mãos.

## Validação de contraste (WCAG 2.1 AA)

- `contrast-check.mjs` (fonte única dos tokens) confere 28 pares por tema: todo texto ≥ 4,5:1 (1.4.3) e componentes/estados ≥ 3:1 (1.4.11). **3 temas escuros: 84/84 pares passam**; a referência clara tem 1 par fora (`--color-warning` 3,97:1, token reservado que o app não usa hoje). Tabela completa em `CONTRAST.md` (`node contrast-check.mjs --markdown`).
- `node contrast-check.mjs --verify-html` garante que os tokens inline do `index.html` são idênticos aos validados; `--write-themes` regenera os `themes/dark-*.css`.
- `verify.mjs` (Playwright + axe-core, usando as dependências do `frontend/`): abre o sketch em Chromium, percorre as 4 abas × 3 telas + estado Gravando, roda a regra `color-contrast` do axe em cada estado (**0 violações nos 15 estados**), tira screenshots e roda **28 checagens de interação** (Aparência muda o tema e o `color-scheme` do celular, Automático segue o SO, passkeys, senha, espaçamento medido, chips, tag livre, switch, timer, pausa, transcrição, salvar, Falar nota, anotações, painel de contraste, ids únicos).
- Decisões de acessibilidade embutidas nos três temas: chips selecionados ganham **✓** (o estado não depende só da cor); campos, chips e switch usam a borda nova `--color-border-strong` (≥ 3:1) enquanto os cards mantêm borda decorativa; fundos "soft" de chips/abas são decorativos (o texto em cima tem ≥ 4,5:1).

## O que mudar no app quando uma variante vencer (próxima fase, fora deste sketch)

1. `tokens.css`: bloco escuro com os 19 tokens da variante (já em `themes/dark-*.css`) + os 4 tokens novos também no claro: `--color-on-primary`, `--color-border-strong`, `--color-danger-soft`, `--color-card-border`.
2. `index.html`/`base.css`: meta e `color-scheme` por aparência (acima); preferência salva no aparelho (localStorage) e aplicada antes do primeiro paint para não piscar.
3. `sessions.css`/`auth.css`: espaçamento de Ajustes da tabela acima + novo card **Aparência** (segmented control) e `settings.css` próprio (hoje Ajustes importa `sessions.css`).
4. `button.css`: `.btn--primary { color: var(--color-on-primary) }` em vez de `--color-surface`; `textfield.css`/`voice.css`: bordas de campos, chips e switch com `--color-border-strong`; `✓` em `.vs-chip--on`.
5. Strings novas (`pt-BR/settings.ts`): `appearanceTitle: 'Aparência'`, `auto: 'Automático'`, `light: 'Claro'`, `dark: 'Escuro'`, `lede: 'Acesso, aparência e privacidade deste caderno.'`, dicas por opção.

## What to Look For
1. **Qual tema** passa a sensação de "caderno à noite" sem parecer app de banco (A), sem perder o castanho (B) e sem ficar doce demais (C)? Abra **Todas** com "Lado a lado" ligado.
2. O **botão primário claro com texto escuro** (Falar nota, Salvar na pauta, Concluir e transcrever) incomoda ou parece certo no escuro?
3. Em **Ajustes**, o respiro proposto resolve a sensação de apertado? Compare em **Ref · Claro atual** (hoje vs. proposta) e ligue "Tela inteira".
4. No **sheet de voz**, o selo `GROQ API`, o ponto vermelho de gravando e a onda ficam legíveis sem chamar atenção demais?
5. Achado à parte: a string `safePill` do app mostra "1 partes" no singular; vale ajustar na próxima fase (não é deste sketch).

## Open Questions
- ~~Vencedor~~ → **C · Cacau** (decidido).
- ~~Ordem dos cards em Ajustes~~ → **Acesso → Aparência → Privacidade**, Privacidade como card (decidido).
- Teste no celular real do dono: qual navegador invertia as cores e se `color-scheme: only light` resolve na escolha "Claro"; leitura em OLED (pretos quentes vs. preto puro); Safari iOS com o PWA instalado.
