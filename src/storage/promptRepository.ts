import { NARRATIVE_PROMPT, SYSTEM_PROMPT, WRITEBACK_PROMPT } from '../content/prompts';
import { dbGet, dbPut } from './indexeddb';

export interface PromptProfile {
  version: 1;
  mainPrompt: string;
  narrativePrompt: string;
  writebackPrompt: string;
  /** true = 用户在提示词工作台保存过，整段覆盖运行时；false = 未定制，身份段按主角身份类型动态装配。 */
  customized: boolean;
  updatedAt: number;
}

type PromptRecord = { key: string; value: PromptProfile };

export function defaultPromptProfile(): PromptProfile {
  return {
    version: 1,
    mainPrompt: SYSTEM_PROMPT,
    narrativePrompt: NARRATIVE_PROMPT,
    writebackPrompt: WRITEBACK_PROMPT,
    customized: false,
    updatedAt: 0,
  };
}

export async function loadPromptProfile(saveId: string): Promise<PromptProfile> {
  const record = await dbGet<PromptRecord>('meta', `prompt:${saveId}`);
  const defaults = defaultPromptProfile();
  // 存在已保存记录即视为用户定制（含旧版无 customized 字段的记录）；未保存过则返回动态默认基线。
  if (!record?.value) return defaults;
  return { ...defaults, ...record.value, customized: true };
}

export async function savePromptProfile(saveId: string, value: PromptProfile): Promise<void> {
  await dbPut('meta', { key: `prompt:${saveId}`, value: { ...value, version: 1, customized: true, updatedAt: Date.now() } });
}
