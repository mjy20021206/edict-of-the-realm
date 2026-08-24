import { NARRATIVE_PROMPT, SYSTEM_PROMPT, WRITEBACK_PROMPT } from '../content/prompts';
import { dbGet, dbPut } from './indexeddb';

export interface PromptProfile {
  version: 1;
  mainPrompt: string;
  narrativePrompt: string;
  writebackPrompt: string;
  updatedAt: number;
}

type PromptRecord = { key: string; value: PromptProfile };

export function defaultPromptProfile(): PromptProfile {
  return {
    version: 1,
    mainPrompt: SYSTEM_PROMPT,
    narrativePrompt: NARRATIVE_PROMPT,
    writebackPrompt: WRITEBACK_PROMPT,
    updatedAt: 0,
  };
}

export async function loadPromptProfile(saveId: string): Promise<PromptProfile> {
  const record = await dbGet<PromptRecord>('meta', `prompt:${saveId}`);
  return { ...defaultPromptProfile(), ...record?.value };
}

export async function savePromptProfile(saveId: string, value: PromptProfile): Promise<void> {
  await dbPut('meta', { key: `prompt:${saveId}`, value: { ...value, version: 1, updatedAt: Date.now() } });
}
