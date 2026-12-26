# Sketch Manifest — App/PWA de Acompanhamento Terapêutico

## Design Direction
Calmo e acolhedor em tons claros suaves (papel quente `#F7F4EE`, cartões `#FFFDF9`), com linguagem híbrida **Editorial + Pauta Limpa (Variante D)** e cor principal **Castanho (`#8E5238`)**. Captura e leitura de notas com serifa acolhedora e respiro generoso; painel da sessão com checklist tátil, conexões visíveis, pós-sessão e envio seletivo privado por padrão.

**Tema escuro (em avaliação, Sketch 006):** tema escuro próprio e quente (espresso/casca/cacau) que mantém papel quente, castanho e sálvia com contraste WCAG AA, declara `color-scheme` para o navegador não inverter cores, e dá respiro (24 px entre cards) só à tela de Ajustes.

## Reference Points
- **Variante A:** Editorial / Caderno (Apple Journal, Day One) — *origem do botão marrom quente e da calma editorial*
- **Variante B:** Tátil e Nítido (Things 3, Bear) — *origem dos checkboxes táteis da pauta*
- **Variante C:** Estruturado Leve (Craft, Notion)
- **Variante D ★:** Mistura (Editorial nas notas + Limpo na pauta) + **Castanho (`#8E5238`)**

## Sketches

| # | Name | Design Question | Winner | Tags |
|---|------|----------------|--------|------|
| 001 | `direcao-visual-e-layout` | Qual linguagem visual e ritmo de tela encaixa melhor no fluxo híbrido Inbox + Sessões? | **★ Síntese D (Mistura + Castanho `#8E5238`)** | `visual`, `layout`, `mobile-pwa` |
| 002 | `gravacao-e-transcricao` | Como deve ser a experiência de gravar áudio (Whisper), proteger contra queda no PWA e revisar a transcrição? | **★ Variante A (Bottom Sheet + revisão rápida)** | `voz`, `whisper`, `inbox`, `captura` |
| 003 | `detalhe-nota-e-conexoes` | Como abrir uma nota, ver texto bruto, explorar conexões antigas e acionar a pergunta reflexiva opcional? | **★ Síntese A+C (Folha + conexões inline + gavetas)** | `nota`, `conexoes`, `ia-reflexiva` |
| 004 | `registro-pos-sessao` | Como registrar o que foi conversado na sessão, insights e combinados da semana sem parecer formulário chato? | **★ Variante A (3 passos curtos + triagem 3 estados)** | `pos-sessao`, `ciclo` |
| 005 | `envio-seletivo-terapeuta` | Como selecionar notas e gerar/revisar o resumo de 1 min (privado por padrão) para o terapeuta? | **★ Variante A (2 passos + prévia exata + cópia fácil do link)** | `terapeuta`, `privacidade`, `v1` |
| 006 | `tema-escuro-e-ajustes` | Qual tema escuro quente mantém a identidade do Sketch 001 D (com AA validado e sem inversão forçada do navegador), e quanto respiro a tela de Ajustes precisa? | **★ Variante C (Cacau) + proposta de respiro em Ajustes** | `tema-escuro`, `ajustes`, `color-scheme`, `acessibilidade`, `mobile-pwa` |
| 007 | `painel-sessoes-fase-3` | Como devem ser a Pauta e a Linha do tempo, a Folha da Nota (edição, tags, áudio guardado, exclusão, conexões) e o Pós-Sessão em 3 passos — nos temas Claro e Cacau? | **★ Aprovado pelo dono (superfícies únicas, Claro + Cacau) — executado na Fase 3 e validado no celular (2026-12-24)** | `sessoes`, `pauta`, `linha-do-tempo`, `folha-nota`, `pos-sessao`, `conexoes`, `fase-3` |
| 008 | `ia-contida-fase-4` | Como devem ser o consentimento destacado no 1º uso de IA, a transparência nos Ajustes, a Folha da Nota com ✦ Organizar texto, ✦ Sugerir tags, radar de padrões híbrido e ✦ Sugerir conexões, a gaveta ✦ Pergunta IA (com o bloco CVV 188) e a Pauta agrupada por tema — nos temas Claro e Cacau? | **★ Aprovado pelo dono (superfícies únicas, Claro + Cacau) — executado na Fase 4 e validado no celular (2026-12-24/25)** | `ia-contida`, `consentimento-lgpd`, `pergunta-ia`, `radar-de-padroes`, `pauta-por-tema`, `fase-4`, `tema-escuro` |
| 009 | `compartilhamento-seletivo-fase-5` | Como devem ser o fluxo de Compartilhamento Seletivo em 2 passos (entrada na Pauta, seleção, prévia de ~1 min com ✦ Sintetizar abertura, `Expira 24h \| 1 leitura \| Só texto`, link com ✓ Link copiado! e revogação separada), a página pública do terapeuta (clique humano `Abrir resumo`, aberta, expirada, consumida, revogada) e Ajustes › Privacidade e dados (links ativos, export JSON / Markdown, transparência dos 3 processadores, apagar tudo digitando APAGAR) com o cartão IA separado — nos temas Claro e Cacau a 360 px? | *(em revisão pelo dono antes de `/gsd-plan-phase 5`)* | `compartilhamento-seletivo`, `link-temporario`, `pagina-publica`, `exportar`, `apagar-tudo`, `transparencia`, `fase-5`, `tema-escuro` |
