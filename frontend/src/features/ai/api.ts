/**
 * Contained AI client (Phase 4, plan 04-02) over the contracts of plan 04-01: the transparency
 * status, the LGPD consent record and the on-demand feature routes. Nothing here runs without a
 * tap, and every call goes to the backend, which alone talks to the provider (the browser never
 * does: CSP `connect-src 'self'`).
 *
 * Every feature call answers one outcome shape through `runAi`: `{ ok: true, value }` or
 * `{ ok: false, reason }`. A feature can therefore never show advice, a half-parsed value or a
 * silent failure (D-04…D-07): a crisis signal is the crisis block, a refused output is a
 * sentence, anything else is the generic error.
 */
import { z } from 'zod';

import { strings } from '@/i18n';
import { ApiError, api } from '@/lib/api';

// Cycle by design (api ↔ useAiConsent): both modules only use each other inside functions, at
// call time, so neither reads the other while it is being evaluated. `runAi` needs the gate and
// the store needs the three consent requests; any other layout would hide that dependency.
import { ensureAiConsent } from './useAiConsent';

const STATUS = '/api/ai/status';
const CONSENT = '/api/ai/consent';

/** `GET /api/ai/status`: the active providers (external or local) and the consent record. */
export const aiStatusSchema = z.object({
  /** `LLM_PROVIDER` code: groq | openrouter | ollama-local | fake. */
  provider: z.string(),
  model: z.string(),
  local: z.boolean(),
  zdr: z.boolean(),
  consent: z.object({
    given: z.boolean(),
    /** ISO timestamp of the consent; null while it was never given, and after a revoke. */
    at: z.string().nullable(),
    /** When the consent was revoked last (optional in the contract). */
    revoked_at: z.string().nullable().optional(),
  }),
  /** The active transcription: `STT_PROVIDER` code, whether it runs locally, and the server-reported
   * model (plan 05-02) — the transparency drawer never shows a client literal (PRV-04). */
  stt: z.object({ provider: z.string(), model: z.string(), local: z.boolean() }),
  /** AI calls the server counted for this user (optional in the contract). */
  calls: z.number().int().optional(),
});
export type AiStatus = z.infer<typeof aiStatusSchema>;

/** A note the client can link to: id and title, never the body. */
export const noteRefSchema = z.object({ id: z.number().int(), title: z.string() });
export type NoteRef = z.infer<typeof noteRefSchema>;

/** One local recurrence of the pattern radar (SQL on the server, no provider call); `notes`
 *  mirrors `note_ids` with the titles the radar links to. */
export const localPatternSchema = z.object({
  kind: z.enum(['tag', 'linked']),
  tag: z.string(),
  count: z.number().int(),
  weeks: z.number().int(),
  note_ids: z.array(z.number().int()),
  notes: z.array(noteRefSchema),
});
export type LocalPattern = z.infer<typeof localPatternSchema>;

const localPatternsSchema = z.object({ local: z.array(localPatternSchema) });

/** Response schemas of the feature routes (plan 04-01). */
export const organizeSchema = z.object({ body: z.string() });
/** `✦ Reescrever` (Phase 4 polish) answers the same shape as organize. */
export const rewriteSchema = organizeSchema;
export const tagsSchema = z.object({ tags: z.array(z.string()) });
export const connectionsSchema = z.object({
  suggestions: z.array(z.object({ note_id: z.number().int(), reason: z.string() })),
});
export const synthesisSchema = localPatternsSchema.extend({
  synth: z.string(),
  note_ids: z.array(z.number().int()),
  /** The titles of the synthesized `note_ids`, for the "Notas relacionadas" links. */
  related: z.array(noteRefSchema),
});
export const questionsSchema = z.object({ questions: z.array(z.string()).min(1).max(2) });
export const themesSchema = z.object({
  groups: z.array(z.object({ title: z.string(), note_ids: z.array(z.number().int()) })),
});

export type OrganizeResult = z.infer<typeof organizeSchema>;
export type RewriteResult = z.infer<typeof rewriteSchema>;
export type TagsResult = z.infer<typeof tagsSchema>;
export type ConnectionsResult = z.infer<typeof connectionsSchema>;
export type LocalPatternsResult = z.infer<typeof localPatternsSchema>;
export type SynthesisResult = z.infer<typeof synthesisSchema>;
export type QuestionsResult = z.infer<typeof questionsSchema>;
export type ThemesResult = z.infer<typeof themesSchema>;

export type AiRefusal = 'consent' | 'crisis' | 'refused' | 'error';
export type AiOutcome<T> = { ok: true; value: T } | { ok: false; reason: AiRefusal };

/** Thrown by the request thunk when the backend answered `{ crisis: true }` (D-07). */
class AiCrisis extends Error {
  constructor() {
    super('crisis');
    this.name = 'AiCrisis';
  }
}

/** The detail code of a FastAPI error (`{"detail": "<code>"}`, or a plain-text body). */
function detailOf(err: ApiError): string | null {
  const text = err.message.trim();
  if (!text) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && 'detail' in parsed) {
      const detail = (parsed as { detail: unknown }).detail;
      return typeof detail === 'string' ? detail : null;
    }
    return null;
  } catch {
    return text;
  }
}

function isConsentRequired(err: unknown): boolean {
  return err instanceof ApiError && err.status === 403 && detailOf(err) === 'ai_consent_required';
}

function isOutputRefused(err: unknown): boolean {
  return err instanceof ApiError && err.status === 422 && detailOf(err) === 'ai_output_refused';
}

function isCrisis(raw: unknown): boolean {
  return (
    raw !== null &&
    typeof raw === 'object' &&
    'crisis' in raw &&
    (raw as { crisis: unknown }).crisis === true
  );
}

/** One schema, one parsing rule for every response: a value that does not fit is an error. */
function parseWith<T>(schema: z.ZodType<T>, raw: unknown): T {
  return schema.parse(raw);
}

/**
 * Wraps one AI request into the outcome shape. Nothing is thrown to the caller: `{ crisis: true }`
 * is `crisis` (D-07), a 422 `ai_output_refused` is `refused`, and every other failure (503, 422
 * `ai_input_too_large`, 404, 401, network, a malformed answer) is `error`.
 *
 * A 403 `ai_consent_required` asks the consent store (D-06): the gate opens once, and after
 * acceptance the request runs exactly once more — its answer is mapped like any other, never
 * gated again. A decline answers `consent`.
 */
export async function runAi<T>(request: () => Promise<T>): Promise<AiOutcome<T>> {
  try {
    return { ok: true, value: await request() };
  } catch (err) {
    if (isConsentRequired(err)) {
      const given = await ensureAiConsent();
      if (!given) return { ok: false, reason: 'consent' };
      try {
        return { ok: true, value: await request() };
      } catch (retry) {
        return refusalOf(retry);
      }
    }
    return refusalOf(err);
  }
}

/**
 * A failure that is not the first consent ask: the crisis marker, a refused output, a consent
 * that vanished between the ask and the retry (still `consent`, never a second gate) or `error`.
 */
function refusalOf(err: unknown): AiOutcome<never> {
  if (err instanceof AiCrisis) return { ok: false, reason: 'crisis' };
  if (isOutputRefused(err)) return { ok: false, reason: 'refused' };
  if (isConsentRequired(err)) return { ok: false, reason: 'consent' };
  return { ok: false, reason: 'error' };
}

function notePath(noteId: number, feature: string): string {
  return `/api/ai/notes/${noteId}/${feature}`;
}

/**
 * POST to a feature route: the crisis marker short-circuits, then the schema decides. Exported
 * for the Phase 5 features that live in their own modules (`features/share/api.ts`), so every AI
 * call keeps the same crisis marker, schema parse and outcome mapping through `runAi`.
 */
export async function postFeature<T>(
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
): Promise<T> {
  const raw = await api.post<unknown>(path, body);
  if (isCrisis(raw)) throw new AiCrisis();
  return parseWith(schema, raw);
}

export async function getAiStatus(): Promise<AiStatus> {
  return parseWith(aiStatusSchema, await api.get<unknown>(STATUS));
}

/** Records the specific consent on the server (204). */
export async function giveAiConsent(): Promise<void> {
  await api.post<undefined>(CONSENT);
}

/** Revokes it (204); every AI route answers 403 from then on. */
export async function revokeAiConsent(): Promise<void> {
  await api.delete<undefined>(CONSENT);
}

/** `✦ Organizar texto`: a cleaned preview of `text`; the note is not changed (D-04). */
export function organizeText(noteId: number, text: string): Promise<AiOutcome<OrganizeResult>> {
  return runAi(() => postFeature(notePath(noteId, 'organize'), organizeSchema, { text }));
}

/**
 * `✦ Reescrever` (Phase 4 polish): the same idea reformulated in the first person; a preview
 * only, like organize. The note changes through `updateNote(…, { body, preserve_original })`.
 */
export function rewriteText(noteId: number, text: string): Promise<AiOutcome<RewriteResult>> {
  return runAi(() => postFeature(notePath(noteId, 'rewrite'), rewriteSchema, { text }));
}

/** `✦ Sugerir tags`: at most five capitalized tags the note does not have yet. */
export function suggestTags(noteId: number): Promise<AiOutcome<TagsResult>> {
  return runAi(() => postFeature(notePath(noteId, 'tags'), tagsSchema));
}

/** `✦ Sugerir conexões`: 1–3 local candidates with a one-sentence reason. */
export function suggestConnections(noteId: number): Promise<AiOutcome<ConnectionsResult>> {
  return runAi(() => postFeature(notePath(noteId, 'connections'), connectionsSchema));
}

/** The local recurrences of the pattern radar (SQL on the server, no provider call, D-03). */
export function localPatterns(noteId: number): Promise<AiOutcome<LocalPatternsResult>> {
  return runAi(async () =>
    parseWith(localPatternsSchema, await api.get<unknown>(notePath(noteId, 'patterns'))),
  );
}

/** `✦ Sintetizar padrão`: the local recurrences plus one short synthesis (D-03). */
export function synthesizePattern(noteId: number): Promise<AiOutcome<SynthesisResult>> {
  return runAi(() => postFeature(notePath(noteId, 'patterns'), synthesisSchema));
}

/** `✦ Pergunta IA`: 1–2 reflective questions, saved on the note by the server (D-05). */
export function askQuestions(noteId: number): Promise<AiOutcome<QuestionsResult>> {
  return runAi(() => postFeature(notePath(noteId, 'questions'), questionsSchema));
}

/** `✦ Agrupar por tema`: the current agenda partitioned into themes; nothing is written (D-04). */
export function groupAgendaThemes(): Promise<AiOutcome<ThemesResult>> {
  return runAi(() => postFeature('/api/ai/agenda/themes', themesSchema));
}

/** Display name of an LLM provider code; an unknown code is shown as it is (transparency). */
export function providerName(code: string): string {
  return (strings.ai.providers as Readonly<Record<string, string>>)[code] ?? code;
}

/**
 * Badge of a provider for Ajustes and for anything that names it: `Local` when it runs on the
 * server, `API externa · sem retenção (ZDR)` only for a known external provider the server
 * flags as ZDR, and the neutral `API externa` otherwise (PRV-04: an unknown code never
 * inherits the ZDR claim of the configuration flag).
 */
export function providerBadge(code: string, provider: { local: boolean; zdr: boolean }): string {
  if (provider.local) return strings.ai.settings.badgeLocal;
  if (provider.zdr && code in strings.ai.providers) return strings.ai.settings.badgeExternalZdr;
  return strings.ai.settings.badgeExternal;
}
