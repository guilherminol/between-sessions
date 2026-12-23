---
spike: 001
idea: therapy-companion-pwa
name: vps-stt-audio-pwa-lgpd
type: research
validates: "Given the owner's 1 vCPU / 3.8 GiB VPS without GPU and an iOS + Android PWA, when choosing the STT option, the audio recording strategy and the privacy/LGPD posture, then a default architecture (Groq whisper-large-v3-turbo behind a pluggable STTProvider, IndexedDB chunk buffering, privacy-by-design) is viable for v1"
verdict: VALIDATED
related:
  - "../../research/exploration-note.md"
  - "../../research/SUMMARY.md"
  - "../../sketches/MANIFEST.md"
tags: [stt, whisper, groq, faster-whisper, pwa, ios, mediarecorder, indexeddb, lgpd, privacy, vps]
origin: "Technical spike from the /gsd-explore session on 2026-12-22; imported verbatim on 2026-12-23 from /data/OpenBot/Shared/dev-gsd/explorations/app-terapia/technical-spike.md"
---

# Spike 001: VPS, STT, PWA Audio and LGPD — Technical Spike

## What This Validates

**Given** the owner's current VPS (1 vCPU AMD EPYC, 3.8 GiB RAM, no GPU, shared with other services) and an iOS + Android PWA built with React (Vite) + FastAPI, **when** choosing the speech-to-text option, the audio recording strategy and the privacy/LGPD posture, **then** a default architecture is viable for v1: Groq `whisper-large-v3-turbo` behind a pluggable `STTProvider`, `MediaRecorder` with IndexedDB chunk buffering, and privacy-by-design (private by default, one-click export/deletion, temporary share links).

## How to Run

Not applicable — this is document research, with no code to execute. The hardware figures in section 1 were measured directly on the VPS on 2026-12-22.

## Research

> Nota de método: fatos abaixo separam o que foi **verificado** (medição direta na VPS ou fontes encontradas na pesquisa) do que ficou **em aberto** (exige teste prático ou conferência de contrato/norma antes de ir para produção).

---

### 1. Diagnóstico Real da VPS Atual vs. Whisper (Local vs. API)

#### Hardware medido nesta VPS (22/12/2026)
- **CPU:** `1` vCPU (`AMD EPYC 9354P`, arquitetura `x86_64` com `AVX2` e `AVX-512` / `avx512_vnni`).
- **RAM:** `3,8 GiB` total (`~1,7 GiB` em uso, `~2,1 GiB` disponível; `2,0 GiB` swap).
- **Disco:** `48 GB` total (`19 GB` livres, 62% em uso).
- **GPU:** nenhuma GPU NVIDIA.
- **Contexto:** a mesma VPS já hospeda OpenBot, Financeiro e serviços auxiliares.

#### Comparação de Opções de Transcrição (STT)

| Opção | Custo estimado | Latência / Carga na VPS | Qualidade em PT-BR | Veredito para este projeto |
|---|---|---|---|---|
| **Groq `whisper-large-v3-turbo` (API)** | ~$0,04 / hora de áudio (~$0,00067/min) | ~216x tempo real (<1 s para áudio de 1 min); **zero carga** na VPS | Alta (`large-v3-turbo`) | **Melhor padrão para sua VPS no v1** |
| **Groq `whisper-large-v3` (API)** | ~$0,111 / hora (~$0,00185/min) | ~189x tempo real; zero carga na VPS | Máxima (`large-v3`) | Alternativa se precisar de precisão máxima |
| **OpenAI `whisper-1` / `gpt-transcribe`** | $0,36 / hora (`whisper-1`) ou $0,27 / hora (`gpt-transcribe`) | Boa; zero carga na VPS | Alta | ~6x a 9x mais caro que Groq Turbo |
| **`faster-whisper` local (`int8` + Silero VAD)** | $0 de API | **Alto risco em 1 vCPU / 2,1 GiB livres:** `large-v3` não cabe com folga; `small`/`base` roda, mas compete com OpenBot/Financeiro | `small`/`base` erra mais nomes próprios e gírias em PT-BR | **Ótimo como opção plugável no open-source** (quem tiver 4+ vCPUs ou GPU roda 100% offline) |

#### Recomendação de Arquitetura (Ponto Forte de Portfólio)
- Implementar uma interface **`STTProvider` plugável** (`groq` | `openai` | `faster-whisper-local`), configurada por variável de ambiente:
  - Na sua VPS atual (1 vCPU, 4 GB RAM), roda leve usando **Groq `whisper-large-v3-turbo`**.
  - No repositório open-source (`docker-compose`), inclui um perfil opcional `local-privacy` com `faster-whisper` (`int8` + Silero VAD) + LLM local (Ollama) para quem quiser zero tráfego externo.

---

### 2. Gravação de Áudio em PWA (iOS Safari e Android)

#### Fatos verificados
- **Evolução do WebM no iOS:** até o iOS 18.3, o Safari não gravava `audio/webm` (só `audio/mp4` com AAC). A partir do **iOS 18.4** (primavera de 2025), o WebKit passou a suportar `audio/webm;codecs=opus` além de `audio/mp4`.
- **Todos os browsers no iOS usam WebKit:** Chrome, Edge e Firefox no iPhone herdam as mesmas limitações do Safari.
- **Pegadinhas reais que quebram PWAs de voz:**
  1. **MIME type fixo quebra dispositivos:** nunca hardcodar `audio/webm`; detectar em tempo de execução via `MediaRecorder.isTypeSupported(...)` na ordem `audio/webm;codecs=opus` -> `audio/webm` -> `audio/mp4`.
  2. **Fragmented MP4 (fMP4) no iOS:** gravações em `audio/mp4` no Safari geram fMP4, que alguns parsers antigos rejeitam -> manter fallback leve de conversão no backend (`ffmpeg`) ou enviar no formato aceito pelo provedor de STT.
  3. **PWA em segundo plano no iOS mata o `MediaStream`:** se o usuário travar a tela ou trocar de app no meio de um desabafo, o `MediaRecorder` pode encerrar abruptamente. **Mitigação obrigatória:** gravar com `timeslice` (ex.: chunks a cada 2–5 s) persistidos imediatamente no `IndexedDB` local para nunca perder o áudio.
  4. **Armadilha de Web Audio API no iOS:** rotear certos blobs gravados no iOS por `AudioContext`/`AnalyserNode` pode gerar áudio silencioso; para visualização de onda durante a gravação, testar explicitamente em iPhone real.

---

### 3. Privacidade, Segurança e LGPD (Saúde Mental)

#### Enquadramento verificado (Lei nº 13.709/2018 - LGPD)
- **Dado pessoal sensível (Art. 11):** relatos emocionais, gatilhos, anotações de terapia e histórico de sessões são dados de saúde mental.
- **Inferências de IA também são sensíveis (Art. 11, § 1º):** padrões emocionais detectados por IA a partir de voz/texto seguem o mesmo rigor legal.
- **Base legal (Art. 11, I vs. II-f):** para um app de diário/bem-estar usado pelo paciente, a base aplicável é **consentimento específico e destacado** (não "tutela da saúde", que se restringe a procedimentos conduzidos por profissionais/serviços de saúde).
- **Direitos do titular (Art. 18):** acesso, correção, **portabilidade** (exportar tudo em JSON/Markdown) e **exclusão definitiva**.
- **Ética profissional (CFP) no v2:** se o v2 evoluir para espaço contínuo com psicólogos brasileiros, é preciso respeitar o sigilo profissional e regras de guarda de prontuário do CFP. Começar no v1 como **ferramenta do paciente com envio seletivo temporário** reduz drasticamente o risco regulatório inicial.

#### Padrão Técnico Recomendado (Privacy-by-Design desde o v1)
1. **TLS obrigatório** (HTTPS via reverse proxy na VPS) + **criptografia em repouso** para o corpo das notas e transcrições.
2. **Descarte automático de áudio por padrão:** após transcrever e confirmar a nota, apagar o arquivo de áudio bruto (ou oferecer toggle explícito "guardar áudio"), reduzindo exposição de dados biométricos de voz.
3. **Transparência explícita de sub-processadores:** exibir claramente na configuração se a transcrição/organização está indo para API externa (ex.: Groq/OpenAI) ou rodando local.
4. **Exportação e deleção em 1 clique:** exportar todo o histórico (Markdown/JSON) e apagar dados permanentemente (tanto para LGPD quanto para portabilidade do usuário).
5. **Links de compartilhamento seletivo (v1):** token aleatório de alta entropia, somente leitura, com **expiração curta** (ex.: 24h ou 72h) e revogação manual imediata pelo paciente.

---

### 4. Referências de Mercado e Onde Está a Brecha

| App | O que faz muito bem | Principais reclamações dos usuários | Modelo de privacidade |
|---|---|---|---|
| **Rosebud** | Memória longa entre semanas; identifica armadilhas de pensamento; elogiado entre sessões | Assinatura cara; **fadiga de IA** (comentários demais quando o usuário só quer desabafar) | Nuvem + APIs de LLM (declara ZDR / sem treino, mas texto passa por servidores terceiros) |
| **Mindsera** | Visual minimalista; voz-para-texto; "lentes" cognitivas para pensar melhor | Custo alto (~$10–15/mês); respostas às vezes genéricas ou alertas bruscos em relatos intensos | Nuvem + sub-processadores de IA (declara sem treino) |
| **Daylio** | Captura em segundos; visualização limpa ("Year in Pixels"); ótimo plano gratuito | **"Anos de dados, zero sabedoria"**: registra muito, mas não conecta episódios nem ajuda a preparar sessões | **Local-first** no dispositivo (backup opcional no iCloud/Drive pessoal) |

#### Posicionamento Único deste Projeto
O espaço pouco explorado que sua ideia ocupa combina quatro pilares raramente juntos:
1. **Zero atrito de captura** (como Daylio/chat por voz), sem IA interrompendo o desabafo.
2. **Fluxo real de paciente em terapia** (pauta viva `pendente -> citado -> rolou`, pós-sessão e conexões entre episódios) — algo que apps genéricos de journaling ignoram.
3. **IA contida e sob demanda** (organizadora + perguntas reflexivas opcionais, sem "coach genérico").
4. **Open-source e self-hosted** com privacidade verificável e provedores plugáveis (API rápida com ZDR ou 100% local).

---

### 5. Itens Em Aberto / Não Verificados (Conferir Antes de Produção)

- **Política exata de Zero Data Retention (ZDR) por plano:** confirmar nos termos vigentes do provedor escolhido (Groq / OpenAI / Anthropic) se o tier gratuito/pay-as-you-go usado na VPS aplica ZDR por padrão ou exige configuração/plano específico (não assumir sem conferir o painel da conta).
- **Benchmark real de `faster-whisper small int8` nesta VPS:** se quiser validar o modo 100% offline na VPS atual de 1 vCPU, rodar um teste cronometrado com 1 áudio real de 60 s em PT-BR medindo pico de RAM e taxa de erro em nomes próprios.
- **Normas detalhadas do CFP (v2):** antes de implementar o espaço contínuo com login de terapeuta no v2, revisar as resoluções vigentes do Conselho Federal de Psicologia sobre registros digitais e telepsicologia para garantir que o app não assuma papel de prontuário sem os controles exigidos.
- **Preços de API:** valores de Groq ($0,04/h Turbo; $0,111/h Large v3) e OpenAI ($0,006/min `whisper-1`; $0,0045/min `gpt-transcribe`) refletem referências levantadas nesta pesquisa; reconfirmar na página oficial de pricing no dia da implementação.

---

## Results

**Verdict: VALIDATED.** The spike answers its question: on the owner's VPS the default transcription path is an external API (Groq `whisper-large-v3-turbo`) behind a pluggable `STTProvider`, the recording layer must detect MIME at runtime and buffer chunks to IndexedDB, and the privacy posture for sensitive mental-health data is consent-based with one-click export/deletion and temporary share links. The owner approved this architecture on 2026-12-23 (stack: React + Vite PWA, FastAPI; `STTProvider` with `groq`, `openai` and `faster-whisper-local` adapters).

**Surprises worth keeping in view:**
- iOS only gained `audio/webm;codecs=opus` recording in 18.4; every iOS browser inherits WebKit, so the mp4 path is still mandatory.
- `audio/mp4` from Safari is fragmented MP4, which some parsers reject — the backend needs a fallback.
- Routing recorded blobs through `AudioContext`/`AnalyserNode` on iOS can produce silent audio; waveform visualizations need a real-device test.

**Open items (verify before production, carried into `.planning/spikes/MANIFEST.md`):**
- Zero Data Retention policy per plan for the chosen provider (Groq / OpenAI / Anthropic).
- Benchmark of `faster-whisper small int8` on this VPS, if the 100% offline mode is to be validated here.
- CFP resolutions on digital records and telepsychology, before any therapist login in v2.
- Reconfirm Groq and OpenAI API pricing on the official pages on implementation day.
