---
sketch: 007
name: painel-sessoes-fase-3
question: "Como devem ser a Pauta e a Linha do tempo da aba Sessões, a Folha da Nota (edição, tags, áudio guardado, exclusão, conexões) e o Pós-Sessão em 3 passos — nos temas Claro e Cacau?"
winner: null
tags: [sessoes, pauta, linha-do-tempo, folha-nota, pos-sessao, conexoes, fase-3, tema-escuro]
---

# Sketch 007: Painel de Sessões (Fase 3) · Claro e Cacau

## Design Question
Registrar as quatro superfícies da Fase 3 (decisões D-01…D-09 de `03-CONTEXT.md`) em protótipos clicáveis nos dois temas aprovados, para o dono aprovar antes de `/gsd-plan-phase 3`: a aba **Sessões** com o seletor `Pauta | Linha do tempo`, a **Folha da Nota** (Síntese 003 A+C) e o **Pós-Sessão** em 3 passos (004 A).

## How to View
Abrir `.planning/sketches/007-painel-sessoes-fase-3/index.html` (ou o preview ao vivo). No topo: **Tema: Claro | Cacau** (troca os 4 celulares ao mesmo tempo) e as abas **1 · Pauta · 2 · Linha do tempo · 3 · Folha da Nota · 4 · Pós-Sessão · Todas**. "⚙ Ferramentas do sketch" tem "Tela inteira (sem rolagem interna)". Tokens idênticos a `themes/default.css` e `themes/dark-cacau.css` (o harness confere).

## Superfícies e interações (tudo clicável)
1. **Pauta** (aba Sessões): seletor segmentado `Pauta | Linha do tempo`; cabeçalho `Sessão #7` com **data da próxima consulta editável** (`Editar` → campo de data → `Salvar data`); **Combinados da semana** com checkbox (marque durante a semana); lista `Para levar · 3` + o item que **rolou da #6** (chip `Rolou da #6`); **tocar num item abre a Folha da Nota** (nenhum controle de status inline na pauta, D-03); CTA **Fechar sessão** → abre o Pós-Sessão.
2. **Linha do tempo**: barra de busca (`Buscar nas notas…`, filtra título e trecho ao digitar) + chips de filtro por tag (`✓` quando ativo, `Limpar`); seção **Desde a última sessão · 23 dez**; **Sessões anteriores** em cartões (`Sessão #6`, resumo da triagem, mood, *O que ficou ressoando* com **Editar → textarea → Salvar**, combinados com checkbox). A mesma busca/filtro serve para o Caderno (D-07).
3. **Folha da Nota**: pill de status no topo (`Para levar ▾` → menu `menuitemradio` com Citado / Rola / Não rolar / Para levar); título e texto `contenteditable` (o bruto é imutável); tags em 1 toque com ✓ (capitalizadas: Ansiedade, Culpa, …); **player discreto** (`▶ 0:42`, barra de progresso) + **Apagar só o áudio** (confirmação inline; o texto continua); **Conexões** inline com **Desvincular** em 1 toque (aparece nas duas folhas); **Excluir nota** discreto com confirmação (`role="alertdialog"`); barra inferior: **Texto bruto** (gaveta com a transcrição verbatim), **+ Conectar** (gaveta com busca + candidatas sugeridas localmente: *2 tags em comum* → *1 tag* → *trecho parecido*; **Conectar** em 1 toque) e **✦ Pergunta IA desabilitado ("em breve")**.
4. **Pós-Sessão** (3 passos, stepper `1 Pauta · 2 O que ficou · 3 Combinados`): passo 1 triagem em 3 estados por item (`✓ Citado` / `→ Rola` / `· Não rolar`) com **contador vivo** (`1 citado(s) · 1 rola(m) · 1 não rolar · 1 sem decidir (rolam sozinhos)`); passo 2 *O que ficou ressoando* (textarea) + **● Ditar por voz** (simula a gravação e o texto entra sozinho) + pílulas *Como você sai hoje?* (`Mais leve`, `Pensativo`, `Mexido`, `Cansado`, escolha única); passo 3 **Combinados da semana** (adicionar/remover); **Pular** em todos os passos e **Salvar e fechar a sessão** → a pauta passa a `Sessão #8` com os combinados no topo, os pendentes rolam, e o cartão `Sessão #7` entra na Linha do tempo (editável depois).

## Validação
- `verify.mjs` (Playwright + axe-core do `frontend/`, servindo o sketch por HTTP): tokens Claro/Cacau idênticos aos arquivos de tema; **axe WCAG 2.0/2.1 A+AA: 0 violações** em cada superfície nos dois temas, na gaveta `+ Conectar` e nas 4 telas lado a lado; **59/59 checagens** (tema aplicado, edição de data, checkbox dos combinados, abrir folha pela pauta, menu de status, chip de tag, player, apagar só o áudio, desvincular, texto bruto, busca + candidatas + conectar, edição de título, botão IA desabilitado, confirmações, busca/filtro da linha do tempo, edição pós-sessão, contador vivo, ditado, pílulas, combinados, fechar a sessão → #8). Capturas em `/tmp/opencode/sketch007/`.
- Achados de acessibilidade já incorporados (levam para o `03-UI-SPEC.md`): a lista de itens da pauta **não usa `aria-label` próprio** (o nome acessível é o conteúdo do cartão, senão o axe acusa *label-content-name-mismatch*); o seletor de superfícies é `role="group"`, não `tablist`.

## What to Look For
1. **Pauta**: o respiro entre `Sessão #7`, combinados e itens parece certo? O CTA `Fechar sessão` está claro sem apertar?
2. **Linha do tempo**: os cartões de sessão (triagem + "O que ficou" + combinados) cabem sem virar formulário?
3. **Folha da Nota**: a pill de status no topo e a barra inferior (Texto bruto · Conectar · Pergunta IA em breve) ficam equilibradas? O player é discreto o bastante? `Excluir nota` está discreto sem ficar escondido?
4. **Pós-Sessão**: os 3 passos parecem curtos? O contador vivo ajuda? As pílulas de estado são suficientes?
5. **Cacau**: os chips de triage (`✓ Citado` em sálvia, `→ Rola` em âmbar, `· Não rolar` em cinza) continuam legíveis no escuro?

## Open Questions (para o dono antes de `/gsd-plan-phase 3`)
- Vencedor: aprovar este protótipo como está, ou ajustar (ordem da Folha: tags antes do áudio? status pill maior?).
- Combinados marcados durante a semana: só no aparelho ou salvos no servidor (recomendado: servidor, campo simples).
- Candidatas na gaveta `+ Conectar`: quantas mostrar (hoje 4) e se aparece o trecho que casou na busca.
- Nomes PT-BR: `Rolou da #6` (item que rolou), `Fechar sessão`, `Apagar só o áudio`, `O que ficou ressoando`.
