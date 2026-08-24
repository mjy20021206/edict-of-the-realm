import { dbDelete, dbGet, dbPut } from './indexeddb';

export interface CustomOpeningDraft {
  schemaVersion: 1;
  scenarioId: string;
  step: number;
  name: string;
  gender: '男' | '女';
  age: number;
  service: '在野' | '仕官';
  force: string;
  city: string;
  ideology: '王道' | '霸道' | '我道' | '割据' | '名利' | '礼教';
  archetype: '统帅' | '猛将' | '谋士' | '政才' | '名士';
  openingBody: string;
  updatedAt: number;
}

type DraftRecord = { key: string; value: unknown };
const draftKey = (scenarioId: string) => `opening-draft:v1:custom:${scenarioId}`;

export function defaultCustomOpeningDraft(scenarioId: string): CustomOpeningDraft {
  return {
    schemaVersion: 1, scenarioId, step: 1, name: '', gender: '男', age: 20,
    service: '在野', force: '', city: '洛阳', ideology: '我道', archetype: '统帅',
    openingBody: '', updatedAt: 0,
  };
}

export function normalizeCustomOpeningDraft(scenarioId: string, value: unknown): CustomOpeningDraft {
  const fallback = defaultCustomOpeningDraft(scenarioId);
  const input = value && typeof value === 'object' ? value as Partial<CustomOpeningDraft> : {};
  const text = (candidate: unknown, defaultValue = '') => typeof candidate === 'string' ? candidate.slice(0, 1200) : defaultValue;
  const ideologies = ['王道', '霸道', '我道', '割据', '名利', '礼教'] as const;
  const archetypes = ['统帅', '猛将', '谋士', '政才', '名士'] as const;
  return {
    schemaVersion: 1,
    scenarioId,
    step: Math.min(4, Math.max(1, Number.isInteger(input.step) ? input.step as number : 1)),
    name: text(input.name).slice(0, 12),
    gender: input.gender === '女' ? '女' : '男',
    age: Math.min(80, Math.max(16, typeof input.age === 'number' && Number.isFinite(input.age) ? Math.round(input.age) : fallback.age)),
    service: input.service === '仕官' ? '仕官' : '在野',
    force: text(input.force).slice(0, 20),
    city: text(input.city, fallback.city).slice(0, 20),
    ideology: ideologies.includes(input.ideology as typeof ideologies[number]) ? input.ideology as typeof ideologies[number] : fallback.ideology,
    archetype: archetypes.includes(input.archetype as typeof archetypes[number]) ? input.archetype as typeof archetypes[number] : fallback.archetype,
    openingBody: text(input.openingBody).slice(0, 1200),
    updatedAt: typeof input.updatedAt === 'number' ? input.updatedAt : 0,
  };
}

export async function loadCustomOpeningDraft(scenarioId: string): Promise<CustomOpeningDraft> {
  const stored = await dbGet<DraftRecord>('meta', draftKey(scenarioId));
  return normalizeCustomOpeningDraft(scenarioId, stored?.value);
}

export async function saveCustomOpeningDraft(value: CustomOpeningDraft): Promise<void> {
  const normalized = normalizeCustomOpeningDraft(value.scenarioId, { ...value, updatedAt: Date.now() });
  await dbPut('meta', { key: draftKey(value.scenarioId), value: normalized });
}

export async function clearCustomOpeningDraft(scenarioId: string): Promise<void> {
  await dbDelete('meta', draftKey(scenarioId));
}
