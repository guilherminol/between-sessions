import { stopLocalStack } from './local-stack';

export default async function globalTeardown(): Promise<void> {
  stopLocalStack();
}
