import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';

import * as aiApi from './api';
import { type AiOutcome, type AiStatus, type OrganizeResult, type TagsResult } from './api';
import {
  acceptAiConsent,
  declineAiConsent,
  ensureAiConsent,
  getAiConsentState,
  resetAiConsentForTests,
  useAiConsent,
} from './useAiConsent';

/** `GET /api/ai/status` before any consent. */
const STATUS: AiStatus = {
  provider: 'groq',
  model: 'openai/gpt-oss-120b',
  local: false,
  zdr: true,
  consent: { given: false, at: null },
  stt: { provider: 'groq', model: 'whisper-large-v3-turbo', local: false },
};

/** The same status once the patient authorized the AI. */
const GIVEN: AiStatus = {
  ...STATUS,
  consent: { given: true, at: '2026-12-24T10:00:00-03:00' },
};

type FetchFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const fetchMock = vi.fn<FetchFn>();

function detail(code: string, status: number): Response {
  return new Response(JSON.stringify({ detail: code }), { status });
}

const getAiStatus = () => vi.mocked(aiApi.getAiStatus);
const giveAiConsent = () => vi.mocked(aiApi.giveAiConsent);
const revokeAiConsent = () => vi.mocked(aiApi.revokeAiConsent);

/** Only the three consent requests are spied (the pattern of auth/test-helpers); the schemas, the outcome wrapper and the feature calls stay real, so `runAi` is exercised with the store and a stubbed `fetch`. */
beforeEach(() => {
  resetAiConsentForTests();
  vi.spyOn(aiApi, 'getAiStatus').mockResolvedValue(STATUS);
  vi.spyOn(aiApi, 'giveAiConsent').mockResolvedValue(undefined);
  vi.spyOn(aiApi, 'revokeAiConsent').mockResolvedValue(undefined);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('useAiConsent — the store', () => {
  it('starts unknown: no status, given null, gate closed, no error', () => {
    const { result } = renderHook(() => useAiConsent());
    expect(result.current).toMatchObject({
      status: null,
      given: null,
      gateOpen: false,
      error: false,
      saving: false,
      revokedAt: null,
    });
    expect(getAiStatus()).not.toHaveBeenCalled();
  });

  it('refresh() loads the status and derives given from consent.given', async () => {
    getAiStatus().mockResolvedValueOnce(GIVEN);
    const { result } = renderHook(() => useAiConsent());
    let ok = false;
    await act(async () => {
      ok = await result.current.refresh();
    });
    expect(ok).toBe(true);
    expect(result.current.status).toEqual(GIVEN);
    expect(result.current.given).toBe(true);
  });

  it('a failed refresh answers false and keeps what was known', async () => {
    getAiStatus().mockRejectedValueOnce(new ApiError(0, 'network error'));
    const { result } = renderHook(() => useAiConsent());
    let ok = true;
    await act(async () => {
      ok = await result.current.refresh();
    });
    expect(ok).toBe(false);
    expect(result.current.status).toBeNull();
    expect(result.current.given).toBeNull();
    expect(result.current.gateOpen).toBe(false);
  });

  it('the snapshot is stable until something changes (useSyncExternalStore contract)', () => {
    const { result } = renderHook(() => useAiConsent());
    const before = result.current;
    act(() => {
      result.current.decline(); // closed gate: ignored, no state change
    });
    expect(result.current.gateOpen).toBe(false);
    expect(before.gateOpen).toBe(false);
    expect(getAiConsentState().gateOpen).toBe(false);
  });

  it('ensure() resolves true at once when consent was given: no gate, no request', async () => {
    getAiStatus().mockResolvedValueOnce(GIVEN);
    const { result } = renderHook(() => useAiConsent());
    await act(async () => {
      await result.current.refresh();
    });
    getAiStatus().mockClear();
    let answer: boolean | null = null;
    await act(async () => {
      answer = await result.current.ensure();
    });
    expect(answer).toBe(true);
    expect(result.current.gateOpen).toBe(false);
    expect(getAiStatus()).not.toHaveBeenCalled();
    expect(giveAiConsent()).not.toHaveBeenCalled();
  });

  it('ensure() fetches the status first when unknown and resolves true without a gate when it says given', async () => {
    getAiStatus().mockResolvedValueOnce(GIVEN);
    const { result } = renderHook(() => useAiConsent());
    let answer: boolean | null = null;
    await act(async () => {
      answer = await result.current.ensure();
    });
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    expect(answer).toBe(true);
    expect(result.current.gateOpen).toBe(false);
    expect(result.current.given).toBe(true);
  });

  it('ensure() opens the gate when consent is missing and stays pending until the user answers', async () => {
    const { result } = renderHook(() => useAiConsent());
    let answer: boolean | null = null;
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.ensure();
      void pending.then((value) => {
        answer = value;
      });
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    expect(result.current.given).toBe(false);
    expect(result.current.error).toBe(false);
    expect(answer).toBeNull();
    expect(giveAiConsent()).not.toHaveBeenCalled();
    void pending;
  });

  it('the gate remembers the element focused when it opened (the opener)', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const { result } = renderHook(() => useAiConsent());
    act(() => {
      void result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    expect(result.current.opener).toBe(opener);
    act(() => result.current.decline());
    expect(result.current.opener).toBeNull();
    opener.remove();
  });

  it('accepting records the consent, refreshes the status, closes the gate and resolves true', async () => {
    const { result } = renderHook(() => useAiConsent());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    getAiStatus().mockResolvedValueOnce(GIVEN);
    await act(async () => {
      await result.current.accept();
    });
    expect(giveAiConsent()).toHaveBeenCalledTimes(1);
    expect(getAiStatus()).toHaveBeenCalledTimes(2);
    expect(result.current.gateOpen).toBe(false);
    expect(result.current.saving).toBe(false);
    expect(result.current.error).toBe(false);
    expect(result.current.given).toBe(true);
    expect(result.current.status).toEqual(GIVEN);
    await expect(pending).resolves.toBe(true);
  });

  it('while the request is in flight the store says saving and nothing is authorized yet', async () => {
    const { result } = renderHook(() => useAiConsent());
    act(() => {
      void result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    let release!: () => void;
    giveAiConsent().mockImplementationOnce(
      () =>
        new Promise<void>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    getAiStatus().mockResolvedValue(GIVEN);
    let accepting!: Promise<void>;
    act(() => {
      accepting = result.current.accept();
    });
    await waitFor(() => expect(result.current.saving).toBe(true));
    expect(result.current.gateOpen).toBe(true);
    expect(result.current.given).toBe(false);
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    await act(async () => {
      release();
      await accepting;
    });
    expect(result.current.saving).toBe(false);
    expect(result.current.gateOpen).toBe(false);
    expect(result.current.given).toBe(true);
  });

  it('declining closes the gate, resolves false and makes no request', async () => {
    const { result } = renderHook(() => useAiConsent());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    act(() => result.current.decline());
    expect(result.current.gateOpen).toBe(false);
    await expect(pending).resolves.toBe(false);
    expect(giveAiConsent()).not.toHaveBeenCalled();
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    expect(result.current.given).toBe(false);
  });

  it('declining is ignored while the request is in flight (the server may already have it)', async () => {
    const { result } = renderHook(() => useAiConsent());
    act(() => {
      void result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    let release!: () => void;
    giveAiConsent().mockImplementationOnce(
      () =>
        new Promise<void>((resolvePromise) => {
          release = resolvePromise;
        }),
    );
    getAiStatus().mockResolvedValue(GIVEN);
    let accepting!: Promise<void>;
    act(() => {
      accepting = result.current.accept();
    });
    await waitFor(() => expect(result.current.saving).toBe(true));
    act(() => result.current.decline());
    expect(result.current.gateOpen).toBe(true);
    await act(async () => {
      release();
      await accepting;
    });
    expect(result.current.gateOpen).toBe(false);
  });

  it('a failing consent request keeps the gate open with the error flag and nothing authorized; declining still works', async () => {
    const { result } = renderHook(() => useAiConsent());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    giveAiConsent().mockRejectedValueOnce(new ApiError(0, 'network error'));
    await act(async () => {
      await result.current.accept();
    });
    expect(result.current.gateOpen).toBe(true);
    expect(result.current.error).toBe(true);
    expect(result.current.saving).toBe(false);
    expect(result.current.given).toBe(false);
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    let answer: boolean | null = null;
    void pending.then((value) => {
      answer = value;
    });
    expect(answer).toBeNull();
    act(() => result.current.decline());
    expect(result.current.gateOpen).toBe(false);
    expect(result.current.error).toBe(false);
    await expect(pending).resolves.toBe(false);
  });

  it('after a failure the patient can try again and the second attempt goes through', async () => {
    const { result } = renderHook(() => useAiConsent());
    let pending!: Promise<boolean>;
    act(() => {
      pending = result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    giveAiConsent().mockRejectedValueOnce(new ApiError(0, 'network error'));
    await act(async () => {
      await result.current.accept();
    });
    expect(result.current.error).toBe(true);
    getAiStatus().mockResolvedValueOnce(GIVEN);
    await act(async () => {
      await result.current.accept();
    });
    expect(giveAiConsent()).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBe(false);
    expect(result.current.gateOpen).toBe(false);
    await expect(pending).resolves.toBe(true);
  });

  it('ensure() while the gate is open joins the pending answer: no second gate, no second status fetch', async () => {
    const { result } = renderHook(() => useAiConsent());
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    act(() => {
      second = result.current.ensure();
    });
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    expect(result.current.gateOpen).toBe(true);
    act(() => result.current.decline());
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(false);
    expect(result.current.gateOpen).toBe(false);
  });

  it('after a decline a new ensure() opens the gate again', async () => {
    const { result } = renderHook(() => useAiConsent());
    act(() => {
      void result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    act(() => result.current.decline());
    expect(result.current.gateOpen).toBe(false);
    let again!: Promise<boolean>;
    act(() => {
      again = result.current.ensure();
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    act(() => result.current.decline());
    await expect(again).resolves.toBe(false);
  });

  it('the gate only opens with a known recipient: a status fetch that fails resolves false', async () => {
    getAiStatus().mockRejectedValueOnce(new ApiError(0, 'network error'));
    const { result } = renderHook(() => useAiConsent());
    let answer: Promise<boolean> | null = null;
    await act(async () => {
      answer = result.current.ensure();
      await answer;
    });
    await expect(answer).resolves.toBe(false);
    expect(result.current.gateOpen).toBe(false);
    expect(giveAiConsent()).not.toHaveBeenCalled();
  });

  it('revoke() calls the endpoint, refreshes the status and remembers the revoke moment', async () => {
    getAiStatus().mockResolvedValueOnce(GIVEN);
    const { result } = renderHook(() => useAiConsent());
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.given).toBe(true);
    getAiStatus().mockResolvedValueOnce(STATUS);
    let ok = false;
    await act(async () => {
      ok = await result.current.revoke();
    });
    expect(ok).toBe(true);
    expect(revokeAiConsent()).toHaveBeenCalledTimes(1);
    expect(getAiStatus()).toHaveBeenCalledTimes(2);
    expect(result.current.given).toBe(false);
    expect(result.current.status).toEqual(STATUS);
    expect(result.current.revokedAt).toEqual(expect.any(String));
    expect(new Date(result.current.revokedAt ?? '').getTime()).not.toBeNaN();
  });

  it('revoke() prefers the revoke timestamp of the server when it sends one', async () => {
    const revoked: AiStatus = {
      ...STATUS,
      consent: { given: false, at: null, revoked_at: '2026-12-24T11:00:00-03:00' },
    };
    getAiStatus().mockResolvedValueOnce(GIVEN).mockResolvedValueOnce(revoked);
    const { result } = renderHook(() => useAiConsent());
    await act(async () => {
      await result.current.refresh();
    });
    await act(async () => {
      await result.current.revoke();
    });
    expect(result.current.revokedAt).toBe('2026-12-24T11:00:00-03:00');
  });

  it('a failed revoke answers false and keeps the consent as it was', async () => {
    getAiStatus().mockResolvedValueOnce(GIVEN);
    const { result } = renderHook(() => useAiConsent());
    await act(async () => {
      await result.current.refresh();
    });
    revokeAiConsent().mockRejectedValueOnce(new ApiError(0, 'network error'));
    let ok = true;
    await act(async () => {
      ok = await result.current.revoke();
    });
    expect(ok).toBe(false);
    expect(result.current.given).toBe(true);
    expect(result.current.revokedAt).toBeNull();
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
  });

  it('the module-level actions are the hook actions', async () => {
    const { result } = renderHook(() => useAiConsent());
    expect(result.current.ensure).toBe(ensureAiConsent);
    expect(result.current.accept).toBe(acceptAiConsent);
    expect(result.current.decline).toBe(declineAiConsent);
  });
});

describe('runAi with the consent store (D-06: one gate, one retry)', () => {
  it('a 403 on a feature call opens the gate; after acceptance the request runs once more and answers the value', async () => {
    fetchMock
      .mockResolvedValueOnce(detail('ai_consent_required', 403))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ body: 'Texto organizado.' }), { status: 200 }),
      );
    getAiStatus().mockResolvedValueOnce(STATUS).mockResolvedValue(GIVEN);
    const { result } = renderHook(() => useAiConsent());
    let outcome!: Promise<AiOutcome<OrganizeResult>>;
    act(() => {
      outcome = aiApi.organizeText(7, 'texto');
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.accept();
    });
    await expect(outcome).resolves.toEqual({ ok: true, value: { body: 'Texto organizado.' } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      '/api/ai/notes/7/organize',
      '/api/ai/notes/7/organize',
    ]);
    expect(giveAiConsent()).toHaveBeenCalledTimes(1);
  });

  it('a declined gate answers consent and the request is not retried', async () => {
    fetchMock.mockResolvedValueOnce(detail('ai_consent_required', 403));
    const { result } = renderHook(() => useAiConsent());
    let outcome!: Promise<AiOutcome<OrganizeResult>>;
    act(() => {
      outcome = aiApi.organizeText(7, 'texto');
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    act(() => result.current.decline());
    await expect(outcome).resolves.toEqual({ ok: false, reason: 'consent' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(giveAiConsent()).not.toHaveBeenCalled();
  });

  it('a 403 while the gate is already open does not open a second gate', async () => {
    fetchMock.mockImplementation(async () => detail('ai_consent_required', 403));
    const { result } = renderHook(() => useAiConsent());
    let first!: Promise<AiOutcome<OrganizeResult>>;
    let second!: Promise<AiOutcome<TagsResult>>;
    act(() => {
      first = aiApi.organizeText(7, 'texto');
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    act(() => {
      second = aiApi.suggestTags(7);
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    // One status fetch, one gate: the second call joined the pending answer
    expect(getAiStatus()).toHaveBeenCalledTimes(1);
    expect(result.current.gateOpen).toBe(true);
    act(() => result.current.decline());
    await expect(first).resolves.toEqual({ ok: false, reason: 'consent' });
    await expect(second).resolves.toEqual({ ok: false, reason: 'consent' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a retry that fails is that failure: no second gate', async () => {
    fetchMock.mockImplementation(async () => detail('ai_consent_required', 403));
    getAiStatus().mockResolvedValue(STATUS);
    const { result } = renderHook(() => useAiConsent());
    let outcome!: Promise<AiOutcome<OrganizeResult>>;
    act(() => {
      outcome = aiApi.organizeText(7, 'texto');
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    await act(async () => {
      await result.current.accept();
    });
    await expect(outcome).resolves.toEqual({ ok: false, reason: 'consent' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(giveAiConsent()).toHaveBeenCalledTimes(1);
    expect(getAiStatus()).toHaveBeenCalledTimes(2);
    expect(result.current.gateOpen).toBe(false);
  });

  it('a retry that answers crisis is the crisis block', async () => {
    fetchMock
      .mockResolvedValueOnce(detail('ai_consent_required', 403))
      .mockResolvedValueOnce(new Response(JSON.stringify({ crisis: true }), { status: 200 }));
    getAiStatus().mockResolvedValueOnce(STATUS).mockResolvedValue(GIVEN);
    const { result } = renderHook(() => useAiConsent());
    let outcome!: Promise<AiOutcome<OrganizeResult>>;
    act(() => {
      outcome = aiApi.organizeText(7, 'texto');
    });
    await waitFor(() => expect(result.current.gateOpen).toBe(true));
    await act(async () => {
      await result.current.accept();
    });
    await expect(outcome).resolves.toEqual({ ok: false, reason: 'crisis' });
  });
});
