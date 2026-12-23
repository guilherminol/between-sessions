---
sketch: 004
name: registro-pos-sessao
question: "Como registrar o que foi conversado na sessão, o destino de cada item da pauta (citado, rolar ou encerrar sem rolar), os insights principais e os combinados da semana?"
winner: A
tags: [pos-sessao, ciclo, pauta, voz]
---

# Sketch 004: Registro Pós-Sessão (Insights e Combinados)

## Decision
- **Vencedor:** **★ Variante A — Fluxo guiado em 3 passos curtos com triagem em 3 estados** (`✓ Citado` · `→ Rola` · `· Não rolar`, seguido de `O que ficou ressoando` com ditado opcional e `Combinados da semana`). Garante que itens abordados indiretamente possam ser encerrados sem rolar para a próxima pauta.

## Design Question
Logo após sair da sessão de terapia, qual formato ajuda a registrar em 30–60 segundos o **destino de cada item da pauta** — podendo marcar como **Citado**, **Rolar p/ próxima** ou **Não rolar / Encerrar** (quando foi abordado indiretamente ou não precisa mais voltar) — junto com **o que ficou ressoando** e **os combinados da semana**?

## Variants (todas com triagem em 3 estados: `✓ Citado` · `→ Rola` · `· Não rolar`)
- **A: Fluxo Guiado em 3 Passos Curtos** — Micro-etapas calmas (`1. Pauta` -> `2. O que ficou` -> `3. Combinados`), todas puláveis, com seletor tátil de 3 estados por item da pauta e contador vivo.
- **B: Voz-First -> IA Monta o Cartão da Sessão** — Fale livremente por 1 min como foi a consulta; o Whisper + IA já preenche a triagem sugerida (inclusive reconhecendo o que foi tratado indiretamente) com pílulas de 3 estados editáveis em 1 toque antes de salvar.
- **C: Folha Única Pós-Sessão (Triagem + Caderno Livre)** — Página editorial única no ritmo do Sketch 003 A+C: triagem de 3 estados no topo, bloco livre de anotações no centro, combinados embaixo e dock inferior com botão de voz em bottom sheet.

## What to Look For
1. O seletor de 3 estados (`✓ Citado` | `→ Rola` | `· Não rolar`) está rápido de bater o olho e alterar em 1 toque?
2. Entre **3 passos curtos (A)**, **Voz-First com IA pré-classificando (B)** e **Folha única (C)**, qual formato (ou mistura) encaixa melhor no seu pós-sessão real?
