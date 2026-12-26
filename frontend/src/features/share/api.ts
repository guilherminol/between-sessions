/**
 * Selective sharing client (Phase 5, plan 05-03) over the contracts of plan 05-01: the
 * deterministic preview, the create / list / revoke of temporary links and the on-demand
 * `✦ Sintetizar abertura` through the Phase 4 AI layers (`runAi`: 403 → gate once → retry;
 * crisis / refused / error outcomes). Every response is parsed with zod; every failure is the
 * typed `ApiError` of `lib/api.ts` (401 → the global unauthorized event).
 *
 * `Só texto` (D-03) never reaches the server: `ShareMode` stops at the two link modes, and the
 * local copy of `document.text` lives in `shareText.ts`.
 */
import { z } from 'zod';

import { postFeature, runAi, type AiOutcome } from '@/features/ai/api';
import { api } from '@/lib/api';

/** The two modes that create a server link; `text` copies locally and is not a server mode (D-03). */
export const SHARE_MODES = ['hours24', 'single_use'] as const;
export const shareModeSchema = z.enum(SHARE_MODES);
export type ShareMode = (typeof SHARE_MODES)[number];

/** `SharePayload` of plan 05-01: the note ids in the order the client chose (≤ 40). */
export interface SharePayload {
  note_ids: number[];
  include_commitments: boolean;
  /** Optional alias / title (≤ 40 chars); empty or absent = anonymous. */
  label?: string;
  /** Optional opening note (≤ 600 chars): what `✦ Sintetizar abertura` fills, editable. */
  intro?: string;
}

const shareNoteSchema = z.object({
  title: z.string(),
  body: z.string(),
  /** PT-BR short date built by the server ("26 de dez."). */
  date: z.string(),
  tags: z.array(z.string()),
});

/** `POST /api/shares/preview`: the exact document the therapist will read, with no ids (R-4). */
export const shareDocumentSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  label: z.string(),
  intro: z.string(),
  notes: z.array(shareNoteSchema),
  commitments: z.array(z.string()),
  /** The one plain-text rendering: what `Só texto` copies. */
  text: z.string(),
});
export type ShareDocument = z.infer<typeof shareDocumentSchema>;

/** `POST /api/shares` 201: the absolute url with the token appears exactly once (R-16). */
export const shareCreatedSchema = z.object({
  id: z.number().int(),
  url: z.string(),
  mode: shareModeSchema,
  created_at: z.string(),
  /** Null for `single_use` links. */
  expires_at: z.string().nullable(),
  label: z.string(),
  note_count: z.number().int(),
});
export type ShareCreated = z.infer<typeof shareCreatedSchema>;

/** `GET /api/shares` rows: `url` is always null — the token lives only in the create answer. */
export const shareRowSchema = z.object({
  id: z.number().int(),
  label: z.string(),
  mode: shareModeSchema,
  created_at: z.string(),
  expires_at: z.string().nullable(),
  used_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
  note_count: z.number().int(),
  url: z.string().nullable(),
});
export type ShareRow = z.infer<typeof shareRowSchema>;

/** `POST /api/ai/share/opening` (plan 05-02): 2–3 editable lines, or `{ crisis: true }`. */
export const openingSchema = z.object({ opening: z.string() });
export type OpeningResult = z.infer<typeof openingSchema>;

const SHARES = '/api/shares';
const OPENING = '/api/ai/share/opening';

/** One parsing rule for the module: a value that does not fit the contract throws, never a half-parsed value. */
function parseOrThrow<T>(schema: z.ZodType<T>, raw: unknown): T {
  return schema.parse(raw);
}

function shareHref(id: number): string {
  return `${SHARES}/${id}`;
}

/** The deterministic preview: the selected notes and commitments as they are on the server now. */
export async function previewShare(payload: SharePayload): Promise<ShareDocument> {
  return parseOrThrow(shareDocumentSchema, await api.post<unknown>(`${SHARES}/preview`, payload));
}

/** Freezes the preview as a snapshot and answers the link (hours24 or single_use). */
export async function createShare(payload: SharePayload, mode: ShareMode): Promise<ShareCreated> {
  return parseOrThrow(shareCreatedSchema, await api.post<unknown>(SHARES, { ...payload, mode }));
}

/** The active links newest first (revoked / expired rows stay listed for a week, R-15). */
export async function listShares(): Promise<ShareRow[]> {
  return parseOrThrow(z.array(shareRowSchema), await api.get<unknown>(SHARES));
}

/** Revokes a link (204, idempotent; 404 for a foreign or unknown id). */
export async function revokeShare(id: number): Promise<void> {
  await api.delete<undefined>(shareHref(id));
}

/**
 * `✦ Sintetizar abertura`: the opening for the selected notes, through the Phase 4 consent door
 * and outcome mapping (D-02, D-14). Preview text only — nothing is stored by this call.
 */
export function synthesizeOpening(
  noteIds: number[],
  includeCommitments: boolean,
): Promise<AiOutcome<OpeningResult>> {
  return runAi(() =>
    postFeature(OPENING, openingSchema, {
      note_ids: noteIds,
      include_commitments: includeCommitments,
    }),
  );
}
