import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { strings } from '@/i18n';
import { UNAUTHORIZED_EVENT } from '@/lib/api';

import { ensureAiConsent } from './useAiConsent';

import {
  type AiStatus,
  askQuestions,
  getAiStatus,
  giveAiConsent,
  groupAgendaThemes,
  localPatterns,
  organizeText,
  postFeature,
  providerBadge,
  providerName,
  revokeAiConsent,
  runAi,
  rewriteText,
  suggestConnections,
  suggestTags,
  synthesizePattern,
} from './api';

/** The consent store is a mock here: these tests pin what `runAi` asks of it and when. */
vi.mock('./useAiConsent', () => ({ ensureAiConsent: vi.fn(async () => false) }));

/** `GET /api/ai/status` of plan 04-01: Groq with ZDR, consent not given yet; `stt.model` is the
 * one-field contract plan 05-02 adds (the server-reported STT model, never a client literal). */
const STATUS: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: false, at: null },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

const LOCAL = [
  {
    kind: 'tag',
    tag: 'Ansiedade',
    count: 4,
    weeks: 6,
    note_ids: [1, 2],
    notes: [
      { id: 1, title: 'Cena de série' },
      { id: 2, title: 'Reunião de terça' },
    ],
  },
] as const;
const RELATED = [
  { id: 1, title: 'Cena de série' },
  { id: 2, title: 'Reunião de terça' },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** An error answer the way FastAPI writes it: `{"detail": "<code>"}`. */
function detailResponse(code: string, status: number): Response {
  return jsonResponse({ detail: code }, status);
}

/** The URL and init of the n-th fetch call, asserted in every test. */
function call(index = 0): [string, RequestInit | undefined] {
  const [url, init] = fetchMock.mock.calls[index] ?? [];
  return [String(url), init];
}

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const fetchMock = vi.fn<FetchFn>();

beforeEach(() => {
  // Vitest's restoreMocks does not touch vi.mock-factory mocks (03-02): reset them by hand.
  vi.mocked(ensureAiConsent).mockResolvedValue(false);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('ai/api — status and consent', () => {
  it('getAiStatus reads GET /api/ai/status with credentials and parses every field', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...STATUS, calls: 3 }));
    const status = await getAiStatus();
    const [url, init] = call();
    expect(url).toBe('/api/ai/status');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
    expect(status).toEqual({ ...STATUS, calls: 3 });
    expect(status.consent.given).toBe(false);
    expect(status.consent.at).toBeNull();
    expect(status.stt).toEqual({ provider: 'groq', model: 'whisper-large-v3-turbo', local: false });
  });

  it('getAiStatus requires the server-reported STT model (PRV-04: the drawer never shows a client literal)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...STATUS, stt: { provider: 'groq', local: false } }),
    );
    await expect(getAiStatus()).rejects.toThrow();
  });

  it('getAiStatus keeps a given consent with its timestamp and an optional revoked_at', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...STATUS,
        consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
      }),
    );
    expect((await getAiStatus()).consent).toEqual({ given: true, at: '2026-12-24T10:00:00-03:00' });

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...STATUS,
        consent: { given: false, at: null, revoked_at: '2026-12-24T11:00:00-03:00' },
      }),
    );
    expect((await getAiStatus()).consent.revoked_at).toBe('2026-12-24T11:00:00-03:00');
  });

  it('getAiStatus refuses a payload without the consent block or with a non-boolean flag', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ provider: 'groq', model: 'm' }));
    await expect(getAiStatus()).rejects.toThrow();
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...STATUS, zdr: 'yes' }));
    await expect(getAiStatus()).rejects.toThrow();
  });

  it('giveAiConsent POSTs /api/ai/consent and treats 204 as success', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(giveAiConsent()).resolves.toBeUndefined();
    const [url, init] = call();
    expect(url).toBe('/api/ai/consent');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBeUndefined();
  });

  it('revokeAiConsent DELETEs /api/ai/consent and treats 204 as success', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(revokeAiConsent()).resolves.toBeUndefined();
    const [url, init] = call();
    expect(url).toBe('/api/ai/consent');
    expect(init?.method).toBe('DELETE');
    expect(init?.credentials).toBe('include');
  });

  it('a failed consent request rejects with the typed ApiError (the store decides what to show)', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(giveAiConsent()).rejects.toMatchObject({ name: 'ApiError', status: 0 });
    fetchMock.mockResolvedValueOnce(detailResponse('ai_consent_required', 403));
    await expect(revokeAiConsent()).rejects.toMatchObject({ name: 'ApiError', status: 403 });
  });
});

describe('ai/api — feature calls', () => {
  it('organizeText posts {text} to /organize and reads {body}', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ body: 'Percebi que penso tanto antes de agir que travo.' }),
    );
    const outcome = await organizeText(7, '  percebi que penso tanto   antes de agir\nque travo. ');
    const [url, init] = call();
    expect(url).toBe('/api/ai/notes/7/organize');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(String(init?.body))).toEqual({
      text: '  percebi que penso tanto   antes de agir\nque travo. ',
    });
    expect(outcome).toEqual({
      ok: true,
      value: { body: 'Percebi que penso tanto antes de agir que travo.' },
    });
  });

  it('rewriteText posts {text} to /rewrite and reads {body}', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ body: 'Hoje eu percebo que penso demais antes de agir e acavo travando.' }),
    );
    const outcome = await rewriteText(7, '  percebi que penso tanto   antes de agir\nque travo. ');
    const [url, init] = call();
    expect(url).toBe('/api/ai/notes/7/rewrite');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(JSON.parse(String(init?.body))).toEqual({
      text: '  percebi que penso tanto   antes de agir\nque travo. ',
    });
    expect(outcome).toEqual({
      ok: true,
      value: { body: 'Hoje eu percebo que penso demais antes de agir e acavo travando.' },
    });
  });

  it('suggestTags posts to /tags with no body and reads {tags}', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ tags: ['Ansiedade', 'Cansaço'] }));
    const outcome = await suggestTags(7);
    expect(call()[0]).toBe('/api/ai/notes/7/tags');
    expect(call()[1]?.method).toBe('POST');
    expect(call()[1]?.body).toBeUndefined();
    expect(outcome).toEqual({ ok: true, value: { tags: ['Ansiedade', 'Cansaço'] } });
  });

  it('suggestConnections reads {suggestions} with note_id and reason', async () => {
    const suggestions = [{ note_id: 9, reason: 'As duas falam de culpa depois de dizer não.' }];
    fetchMock.mockResolvedValueOnce(jsonResponse({ suggestions }));
    const outcome = await suggestConnections(7);
    expect(call()[0]).toBe('/api/ai/notes/7/connections');
    expect(call()[1]?.method).toBe('POST');
    expect(outcome).toEqual({ ok: true, value: { suggestions } });
  });

  it('localPatterns GETs /patterns (no provider call) and reads {local}', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ local: LOCAL }));
    const outcome = await localPatterns(7);
    const [url, init] = call();
    expect(url).toBe('/api/ai/notes/7/patterns');
    expect(init?.method).toBe('GET');
    expect(init?.body).toBeUndefined();
    expect(outcome).toEqual({ ok: true, value: { local: LOCAL } });
  });

  it('localPatterns reads both recurrence kinds (tag and linked)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        local: [
          ...LOCAL,
          {
            kind: 'linked',
            tag: '',
            count: 2,
            weeks: 3,
            note_ids: [9, 11],
            notes: [
              { id: 9, title: 'Culpa no domingo' },
              { id: 11, title: 'Trabalho e ansiedade' },
            ],
          },
        ],
      }),
    );
    const outcome = await localPatterns(7);
    expect(outcome.ok && outcome.value.local.map((line) => line.kind)).toEqual(['tag', 'linked']);
  });

  it('synthesizePattern posts to /patterns and reads {local, synth, note_ids, related}', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        local: LOCAL,
        synth: 'A culpa aparece depois de cada não dito.',
        note_ids: [1, 2],
        related: RELATED,
      }),
    );
    const outcome = await synthesizePattern(7);
    expect(call()[0]).toBe('/api/ai/notes/7/patterns');
    expect(call()[1]?.method).toBe('POST');
    expect(outcome).toEqual({
      ok: true,
      value: {
        local: LOCAL,
        synth: 'A culpa aparece depois de cada não dito.',
        note_ids: [1, 2],
        related: RELATED,
      },
    });
  });

  it('askQuestions reads 1–2 {questions} and refuses an empty or oversized list', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ questions: ['O que você nota antes de travar?'] }),
    );
    expect(await askQuestions(7)).toEqual({
      ok: true,
      value: { questions: ['O que você nota antes de travar?'] },
    });
    expect(call()[0]).toBe('/api/ai/notes/7/questions');
    fetchMock.mockResolvedValueOnce(jsonResponse({ questions: [] }));
    expect(await askQuestions(7)).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(jsonResponse({ questions: ['a?', 'b?', 'c?'] }));
    expect(await askQuestions(7)).toEqual({ ok: false, reason: 'error' });
  });

  it('groupAgendaThemes posts /api/ai/agenda/themes and reads {groups}', async () => {
    const groups = [{ title: 'Dizer não', note_ids: [1, 2] }];
    fetchMock.mockResolvedValueOnce(jsonResponse({ groups }));
    const outcome = await groupAgendaThemes();
    const [url, init] = call();
    expect(url).toBe('/api/ai/agenda/themes');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    expect(outcome).toEqual({ ok: true, value: { groups } });
  });

  it('a hallucinated suggestion without a reason is refused by the schema (error, never shown)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ suggestions: [{ note_id: 9 }] }));
    expect(await suggestConnections(7)).toEqual({ ok: false, reason: 'error' });
  });

  it('postFeature is exported for the other features: it posts a route, parses with the given schema and throws the crisis marker (plan 05-03)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ opening: 'Essa semana pensei em Ansiedade e Trabalho.' }),
    );
    const value = await postFeature('/api/ai/share/opening', z.object({ opening: z.string() }), {
      note_ids: [1, 2],
      include_commitments: true,
    });
    expect(call()[0]).toBe('/api/ai/share/opening');
    expect(call()[1]?.method).toBe('POST');
    expect(JSON.parse(String(call()[1]?.body))).toEqual({
      note_ids: [1, 2],
      include_commitments: true,
    });
    expect(value).toEqual({ opening: 'Essa semana pensei em Ansiedade e Trabalho.' });

    fetchMock.mockResolvedValueOnce(jsonResponse({ crisis: true }));
    await expect(
      postFeature('/api/ai/share/opening', z.object({ opening: z.string() }), { note_ids: [1] }),
    ).rejects.toMatchObject({ name: 'AiCrisis' });

    fetchMock.mockResolvedValueOnce(jsonResponse({ text: 'not an opening' }));
    await expect(
      postFeature('/api/ai/share/opening', z.object({ opening: z.string() }), { note_ids: [1] }),
    ).rejects.toThrow();
  });
});

/** Every POST feature route shares the same outcome contract. */
const POST_CALLS = [
  ['organizeText', () => organizeText(7, 'texto'), '/api/ai/notes/7/organize'],
  ['rewriteText', () => rewriteText(7, 'texto'), '/api/ai/notes/7/rewrite'],
  ['suggestTags', () => suggestTags(7), '/api/ai/notes/7/tags'],
  ['suggestConnections', () => suggestConnections(7), '/api/ai/notes/7/connections'],
  ['synthesizePattern', () => synthesizePattern(7), '/api/ai/notes/7/patterns'],
  ['askQuestions', () => askQuestions(7), '/api/ai/notes/7/questions'],
  ['groupAgendaThemes', () => groupAgendaThemes(), '/api/ai/agenda/themes'],
] as const;

describe('runAi — outcome mapping', () => {
  it.each(POST_CALLS)(
    '%s answers crisis when the server says {crisis: true}',
    async (_, run, path) => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ crisis: true }));
      expect(await run()).toEqual({ ok: false, reason: 'crisis' });
      expect(call()[0]).toBe(path);
    },
  );

  it('maps 403 ai_consent_required to consent', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('ai_consent_required', 403));
    expect(await organizeText(7, 'texto')).toEqual({ ok: false, reason: 'consent' });
  });

  it('maps 422 ai_output_refused to refused (the raw output is never a value)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{"detail":"ai_output_refused"}', { status: 422 }),
    );
    expect(await suggestTags(7)).toEqual({ ok: false, reason: 'refused' });
  });

  it('maps 422 ai_input_too_large, 503 ai_unavailable, 404 and 403 from the Origin check to error', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('ai_input_too_large', 422));
    expect(await organizeText(7, 'texto')).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(detailResponse('ai_unavailable', 503));
    expect(await suggestTags(7)).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(detailResponse('note not found', 404));
    expect(await askQuestions(7)).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(detailResponse('origin not allowed', 403));
    expect(await groupAgendaThemes()).toEqual({ ok: false, reason: 'error' });
  });

  it('a network failure is an error outcome, never a rejection', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await organizeText(7, 'texto')).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await localPatterns(7)).toEqual({ ok: false, reason: 'error' });
  });

  it('a 200 without the expected shape is an error (no half-parsed value reaches the UI)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({}));
    expect(await organizeText(7, 'texto')).toEqual({ ok: false, reason: 'error' });
    fetchMock.mockResolvedValueOnce(new Response('not json', { status: 200 }));
    expect(await suggestTags(7)).toEqual({ ok: false, reason: 'error' });
  });

  it('a 401 fires the global unauthorized event and reads as error', async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    fetchMock.mockResolvedValueOnce(new Response('unauthorized', { status: 401 }));
    expect(await askQuestions(7)).toEqual({ ok: false, reason: 'error' });
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });

  it('runAi wraps any request with the same outcome shape', async () => {
    expect(await runAi(async () => 'valor')).toEqual({ ok: true, value: 'valor' });
    expect(
      await runAi(async () => {
        throw new Error('boom');
      }),
    ).toEqual({ ok: false, reason: 'error' });
  });

  it('a 403 ai_consent_required asks the consent store and retries the request once after acceptance', async () => {
    vi.mocked(ensureAiConsent).mockResolvedValue(true);
    fetchMock
      .mockResolvedValueOnce(detailResponse('ai_consent_required', 403))
      .mockResolvedValueOnce(jsonResponse({ body: 'Texto organizado.' }));
    const outcome = await organizeText(7, 'texto');
    expect(ensureAiConsent).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(call(1)[0]).toBe('/api/ai/notes/7/organize');
    expect(JSON.parse(String(call(1)[1]?.body))).toEqual({ text: 'texto' });
    expect(outcome).toEqual({ ok: true, value: { body: 'Texto organizado.' } });
  });

  it('a declined gate answers consent and nothing is retried', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('ai_consent_required', 403));
    expect(await suggestTags(7)).toEqual({ ok: false, reason: 'consent' });
    expect(ensureAiConsent).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('the retry is never gated again: a second 403 answers consent without a second ask', async () => {
    vi.mocked(ensureAiConsent).mockResolvedValue(true);
    fetchMock.mockImplementation(async () => detailResponse('ai_consent_required', 403));
    expect(await askQuestions(7)).toEqual({ ok: false, reason: 'consent' });
    expect(ensureAiConsent).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('the retry maps its own answer: crisis, refused and error read the same as a first attempt', async () => {
    vi.mocked(ensureAiConsent).mockResolvedValue(true);
    fetchMock
      .mockResolvedValueOnce(detailResponse('ai_consent_required', 403))
      .mockResolvedValueOnce(jsonResponse({ crisis: true }));
    expect(await organizeText(7, 'texto')).toEqual({ ok: false, reason: 'crisis' });
    fetchMock
      .mockResolvedValueOnce(detailResponse('ai_consent_required', 403))
      .mockResolvedValueOnce(detailResponse('ai_output_refused', 422));
    expect(await organizeText(7, 'texto')).toEqual({ ok: false, reason: 'refused' });
    fetchMock
      .mockResolvedValueOnce(detailResponse('ai_consent_required', 403))
      .mockResolvedValueOnce(detailResponse('ai_unavailable', 503));
    expect(await organizeText(7, 'texto')).toEqual({ ok: false, reason: 'error' });
    expect(ensureAiConsent).toHaveBeenCalledTimes(3);
  });

  it('only a 403 with the consent detail asks the store', async () => {
    fetchMock.mockResolvedValueOnce(detailResponse('origin not allowed', 403));
    expect(await groupAgendaThemes()).toEqual({ ok: false, reason: 'error' });
    expect(ensureAiConsent).not.toHaveBeenCalled();
  });
});

describe('provider display helpers', () => {
  it('providerName names the provider codes of the contract and shows an unknown code as is', () => {
    expect(providerName('groq')).toBe('Groq API');
    expect(providerName('openrouter')).toBe('OpenRouter');
    expect(providerName('ollama-local')).toBe('Ollama (local)');
    expect(providerName('fake')).toBe('Teste (fake)');
    expect(providerName('azure-openai')).toBe('azure-openai');
  });

  it('providerBadge reads local, external with ZDR for a known provider, and neutral otherwise', () => {
    const { badgeExternalZdr, badgeExternal, badgeLocal } = strings.ai.settings;
    expect(providerBadge('groq', { local: false, zdr: true })).toBe(badgeExternalZdr);
    expect(providerBadge('groq', { local: false, zdr: false })).toBe(badgeExternal);
    expect(providerBadge('ollama-local', { local: true, zdr: false })).toBe(badgeLocal);
    // PRV-04 boundary: an unknown provider never inherits the ZDR claim from the config flag
    expect(providerBadge('azure-openai', { local: false, zdr: true })).toBe(badgeExternal);
  });
});

describe('ai strings', () => {
  it('carry the Copywriting Contract of the consent gate, the status messages and the crisis block', () => {
    expect(strings.ai.consent.eyebrow).toBe('Uso de inteligência artificial');
    expect(strings.ai.consent.title).toBe('Antes de usar a IA');
    expect(strings.ai.consent.accept).toBe('Entendi e autorizo');
    expect(strings.ai.consent.decline).toBe('Agora não');
    expect(strings.ai.consent.saving).toBe('Registrando…');
    expect(strings.ai.consent.whoBodyExternal).toBe(
      '{provider}, API externa sem retenção de dados. Você pode trocar o provedor nos Ajustes.',
    );
    expect(strings.ai.consent.whoBodyLocal).toBe(
      '{provider}, rodando no seu próprio servidor. Nada sai daqui.',
    );
    expect(strings.ai.status.refused).toBe(
      'A resposta veio fora do combinado e não foi mostrada. Tente de novo.',
    );
    expect(strings.ai.status.consentRequired).toBe(
      'Autorize o uso de IA em Ajustes › IA para usar este recurso.',
    );
    expect(strings.ai.crisis.title).toBe('Um apoio agora');
    expect(strings.ai.crisis.phone).toBe('CVV · ligue 188');
    expect(strings.ai.crisis.phoneHref).toBe('tel:188');
    expect(strings.ai.crisis.therapist).toBe(
      'Fale também com seu terapeuta ou com alguém de confiança. Este recurso não oferece aconselhamento.',
    );
  });

  it('carry the Ajustes › IA card copy and the provider names by code', () => {
    expect(strings.ai.settings.title).toBe('Inteligência artificial');
    expect(strings.ai.settings.badgeExternalZdr).toBe('API externa · sem retenção (ZDR)');
    expect(strings.ai.settings.badgeLocal).toBe('Local · nada sai do servidor');
    expect(strings.ai.settings.consentRevoked).toBe('Revogado em {date}');
    expect(strings.ai.settings.revokeTitle).toBe('Revogar o uso de IA?');
    expect(strings.ai.providers).toEqual({
      groq: 'Groq API',
      openrouter: 'OpenRouter',
      'ollama-local': 'Ollama (local)',
      fake: 'Teste (fake)',
    });
  });
});
