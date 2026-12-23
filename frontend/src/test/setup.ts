import 'fake-indexeddb/auto';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { installRecorderMocks, resetRecorderMocks } from './recorder-mocks';

// jsdom's Blob does not survive fake-indexeddb's structured clone (it comes back as a plain
// object); Node's Blob does, so chunk round-trips behave like they do in a real browser.
(globalThis as unknown as { Blob: typeof Blob }).Blob = NodeBlob as unknown as typeof Blob;
// jsdom's FormData only accepts jsdom Blobs; with Node's Blob above, multipart bodies in tests use
// Node's FormData/File too (fetch is always mocked in unit tests).
(globalThis as unknown as { FormData: typeof FormData }).FormData = (
  globalThis as unknown as { FormData: typeof FormData }
).FormData;
import { FormData as NodeFormData } from 'undici';
(globalThis as unknown as { FormData: typeof FormData }).FormData =
  NodeFormData as unknown as typeof FormData;
(globalThis as unknown as { File: typeof File }).File = NodeFile as unknown as typeof File;

// Voice engine mocks (plan 02-02): inert by default, enabled per test through recorderMocks.
installRecorderMocks();

afterEach(() => {
  cleanup();
  resetRecorderMocks();
});
