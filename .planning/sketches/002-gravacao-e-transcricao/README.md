---
sketch: 002
name: gravacao-e-transcricao
question: "Como deve ser a experiência de gravar áudio (Whisper), proteger contra queda no PWA e revisar a nota transcrita?"
winner: A
tags: [voz, whisper, inbox, captura]
---

# Sketch 002: Gravação por Voz e Transcrição (Whisper)

## Decision
- **Vencedor:** **Variante A — Bottom Sheet com revisão rápida** (grava sem sair do Inbox, mostra proteção offline em chunks no IndexedDB e apresenta prévia da nota limpa com toggle do texto bruto e tags editáveis antes de salvar).

## Design Question
No momento exato em que um pensamento ou gatilho surge no celular, qual fluxo de gravação e transcrição entrega menos atrito e mais conforto emocional, mantendo segurança contra perda de áudio no PWA (chunks locais no IndexedDB) e transparência entre nota limpa e transcrição bruta?

## Variants (todas em Variante D + Castanho `#8E5238`)
- **A: Bottom Sheet com revisão rápida** — Sobe uma gaveta calma sobre o Inbox; ao parar, mostra prévia da nota limpa + toggle do bruto + tags editáveis antes de salvar.
- **B: Tela cheia silenciosa (Modo Desabafo)** — Tudo some para deixar apenas papel quente, um pulso calmo e foco total na fala (ótimo para momentos tensos); depois abre tela calma de revisão.
- **C: Gravação inline instantânea (Zero revisão obrigatória)** — O próprio card do Inbox vira gravador em linha (estilo áudio de chat); ao enviar, já entra na lista transcrevendo em segundo plano sem passo extra.

## What to Look For
1. Você prefere **revisar antes de salvar** (A e B) ou **mandar direto e deixar a IA organizar em segundo plano** (C)?
2. Na hora de falar algo mais sensível, o **espaço silencioso em tela cheia** (B) acalma ou parece "demais" comparado ao bottom sheet (A) / inline (C)?
3. O indicador de **salvamento local (proteção iOS PWA)** e o acesso à **transcrição bruta** estão claros sem poluir?
