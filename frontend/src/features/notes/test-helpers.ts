import { vi } from 'vitest';

import type { Note, NoteUpdate } from './api';

/** The note on the sheet: dictated today, one tag, no kept audio. */
export function note(overrides: Partial<Note> = {}): Note {
  return {
    id: 7,
    client_id: '3f1c9a6e-1b2d-4c3e-9f8a-7b6c5d4e3a21',
    title: 'Cena de série disparou busca por certeza',
    body: 'Percebi que penso tanto antes de agir\nque travo.',
    occurred_at: new Date().toISOString(),
    status: 'para_levar',
    source: 'voice',
    raw_transcript: '  Percebi que penso tanto   antes de agir\n\n\nque travo.  ',
    tags: [{ id: 1, name: 'Ansiedade', kind: 'emotion' }],
    has_audio: false,
    appointment_id: null,
    ai_questions: null,
    ai_questions_at: null,
    original_body: null,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

/** What the server answers to a PATCH: the note with the patch applied (tags come back as rows). */
export function applyPatch(base: Note, patch: NoteUpdate): Note {
  const { tags, preserve_original: _flag, ...rest } = patch;
  // The server's rule (plan 04 polish): the typed body is snapshotted once, before an AI accept.
  const snapshot =
    _flag && base.source === 'text' && base.original_body === null && base.body !== rest.body
      ? { original_body: base.body }
      : {};
  return {
    ...base,
    ...snapshot,
    ...rest,
    tags: tags
      ? tags.map((name, index) => ({ id: 100 + index, name, kind: 'custom' as const }))
      : base.tags,
  };
}

/** Exact text match (Testing Library normalizes the node text but not a string matcher). */
export const verbatim =
  (content: string | null) =>
  (_: string, el: Element | null): boolean =>
    el?.textContent === content;

/**
 * Partial mock of `./api` for the component tests: every request mocked, the schemas and
 * `STATUS_ORDER` real. Used inside `vi.mock('./api', ...)` factories.
 */
export async function mockNotesApi(): Promise<Record<string, unknown>> {
  const actual = await vi.importActual<typeof import('./api')>('./api');
  return {
    ...actual,
    getNote: vi.fn(),
    updateNote: vi.fn(),
    deleteNote: vi.fn(),
    listConnections: vi.fn(),
    link: vi.fn(),
    unlink: vi.fn(),
    candidates: vi.fn(),
    fetchAudio: vi.fn(),
    eraseAudio: vi.fn(),
  };
}

export const BLOB_URL = 'blob:http://localhost/note-7';

/** jsdom has no Blob URL API: both functions are stubbed and removed again by the caller. */
export function stubObjectUrl(): void {
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(() => BLOB_URL),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
}

export function unstubObjectUrl(): void {
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
}
