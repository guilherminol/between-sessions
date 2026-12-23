---
title: "Exploração: App/PWA de Acompanhamento Terapêutico (Paciente-First)"
date: "2026-12-22"
context: "Sessão /gsd-explore conduzida com o usuário antes de criar repositório ou código"
status: "draft"
related_files:
  - "./technical-spike.md"
---

# App/PWA de Acompanhamento Terapêutico (Paciente-First)

## 1. Problema e Motivação

Hoje as anotações para terapia ficam espalhadas em chats ou notas soltas. Faltam três coisas no fluxo real entre sessões:
1. **Linha do tempo consistente por data**, sabendo rapidamente o que aconteceu desde a última consulta.
2. **Controle do ciclo de pauta**, diferenciando o que já foi falado na sessão do que ficou pendente e precisa voltar na próxima.
3. **Registro das sessões e conexões**, guardando o que foi conversado no consultório e ligando episódios novos a anotações anteriores (ex.: uma cena de série que dispara uma reflexão sobre um gatilho da semana passada).

## 2. Visão do Produto e Público

- **Lançamento (v1):** nasce enxuto como **MVP pessoal na VPS do usuário** (dogfooding real nas próprias sessões de terapia), mas já desenhado com capricho arquitetural para ser um **projeto open-source e portfólio técnico de Engenharia de IA** (self-hostable, limpo, privacy-first, sem "AI slop").
- **Experiência principal (interface híbrida):**
  - **Inbox ultra-rápido (captura):** abrir no celular e descarregar um pensamento em segundos por voz ou texto, sem formulários nem atrito.
  - **Painel de sessões (organização):** linha do tempo datada, pauta viva para a próxima consulta, conexões entre notas e histórico pós-sessão.

## 3. Funcionalidades Core (v1)

1. **Voz para nota limpa (Whisper / STT):** gravação rápida transformada em nota datada e organizada, sempre preservando a transcrição original intacta.
2. **Pauta viva entre sessões:** cada nota nasce como `para levar`; durante ou após a sessão o paciente marca o que foi citado, arquiva o resolvido e o que não deu tempo rola automaticamente para a próxima sessão.
3. **Registro pós-sessão:** espaço rápido logo após a terapia para anotar o que foi conversado, insights principais e combinados para testar na semana.
4. **Conexões, tags e radar de padrões:** vincular notas relacionadas manualmente ou por sugestão da IA, marcar emoções/gatilhos em 1 toque (opcional) e enxergar temas recorrentes ao longo das semanas.
5. **Papel da IA (organizadora + perguntas reflexivas opcionais):**
   - Limpa texto ditado (preservando o original), sugere tags/conexões, agrupa a pauta por tema e aponta padrões recorrentes.
   - Sugere 1 a 2 **perguntas reflexivas curtas e opcionais** para aprofundar o pensamento antes da sessão.
   - **Limite explícito:** nunca atua como terapeuta, nunca dá conselhos genéricos ("coach de IA") e nunca interrompe um desabafo sem ser acionada.
6. **Ponte com o terapeuta no v1 (privado por padrão + envio seletivo):**
   - Tudo nasce 100% privado (evitando autocensura).
   - Antes da sessão, o paciente pode gerar uma visão limpa ("modo consultório") ou compartilhar seletivamente apenas notas escolhidas / um resumo de 1 minuto (link temporário ou exportação), sem exigir que o psicólogo crie conta.

## 4. Evolução Planejada (v2)

- **Espaço contínuo paciente + terapeuta:** vínculo opcional entre conta do paciente e conta do terapeuta.
- **Visibilidade granular:** o paciente continua no controle, decidindo nota a nota o que fica `só meu` vs. `visível para o terapeuta`.
- **Mão dupla leve:** espaço para o terapeuta registrar combinados, perguntas ou tarefas entre sessões (sem substituir o prontuário clínico formal).

## 5. Fluxo Principal

```mermaid
flowchart LR
    A["Inbox rápido (voz/texto)"] --> B["Whisper + IA organizadora"]
    B --> C["Nota datada + perguntas reflexivas"]
    C --> D["Pauta viva (pendente / citado)"]
    D --> E["Envio seletivo p/ terapeuta (v1)"]
    D --> F["Sessão + Registro pós-sessão"]
    F -->|"O que sobrou rola"| D
    F --> G["Conexões e radar de padrões"]
    E -.->|"Evolução v2"| H["Espaço contínuo paciente + terapeuta"]
```

## 6. Decisões em Aberto (para antes de abrir o projeto no Dev GSD)

- **Nome do projeto** e licença open-source (ex.: MIT ou AGPL-3.0).
- **Stack técnica** (ex.: Next.js/Vite PWA + backend Python/FastAPI ou Node/TypeScript + SQLite/PostgreSQL com busca vetorial/FTS).
- **Provedor padrão de STT e LLM na VPS** (ver trade-offs em `./technical-spike.md`).
- **Momento de início:** começar em paralelo ou guardar como semente até fechar as fases pendentes do TCC.
