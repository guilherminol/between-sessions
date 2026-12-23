import { ensureLocalStack, stackMode } from './local-stack';

export default async function globalSetup(): Promise<void> {
  if (stackMode === 'external') return;
  await ensureLocalStack();
}
