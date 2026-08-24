import type generatedModule from './generated/san14Officers.generated.json';

export type San14OfficerStatus = 'absent' | 'free' | 'not-debuted' | 'serving' | 'undiscovered';

export interface San14OfficerScenarioState {
  status: San14OfficerStatus;
  location?: string;
  force?: string;
  raw?: string;
}

export interface San14Officer {
  id: string;
  name: string;
  gender: string | number | null;
  birthYear: number | null;
  debutYear: number | null;
  deathYear: number | null;
  lifespan: number | null;
  stats: {
    leadership: number | null;
    strength: number | null;
    intelligence: number | null;
    politics: number | null;
    charisma: number | null;
    total: number | null;
  };
  doctrine: string | number | null;
  policies: string[];
  formations: string[];
  traits: string[];
  tactics: string[];
  scenarios: Record<string, San14OfficerScenarioState>;
  sourceRows: [number, number];
}

export interface San14OfficerRelation {
  officerId: string;
  name: string;
  affinity: number | null;
  links: {
    star: string[];
    double: string[];
    circle: string[];
    cross: string[];
  };
  dislikes: string[];
  loves: string[];
  spouses: string[];
  sworn: string[];
  father: string[];
  mother: string[];
}

export interface San14OfficerData {
  manifest: {
    source: string;
    sourceSha256: string;
    contractVersion: number;
    scenarioCount: number;
    officerCount: number;
    relationCount: number;
  };
  scenarios: string[];
  officers: San14Officer[];
  relations: San14OfficerRelation[];
}

type OfficerModuleShape = { default: San14OfficerData };
type GeneratedOfficerModule = typeof generatedModule;

let dataPromise: Promise<San14OfficerData> | undefined;

export function loadSan14OfficerData(): Promise<San14OfficerData> {
  dataPromise ??= import('./generated/san14Officers.generated.json')
    .then((module: GeneratedOfficerModule & OfficerModuleShape) => module.default as unknown as San14OfficerData);
  return dataPromise;
}

export async function findSan14Officer(query: string): Promise<San14Officer | undefined> {
  const normalized = query.trim();
  if (!normalized) return undefined;
  const data = await loadSan14OfficerData();
  return data.officers.find((officer) => officer.id === normalized || officer.name === normalized);
}

export async function listSan14Officers(options: {
  scenario?: string;
  force?: string;
  status?: San14OfficerStatus;
  query?: string;
  limit?: number;
} = {}): Promise<San14Officer[]> {
  const data = await loadSan14OfficerData();
  const query = options.query?.trim().toLocaleLowerCase('zh-CN');
  const filtered = data.officers.filter((officer) => {
    if (query && !officer.name.toLocaleLowerCase('zh-CN').includes(query) && !officer.id.includes(query)) return false;
    if (options.scenario) {
      const state = officer.scenarios[options.scenario];
      if (!state || (options.status && state.status !== options.status)) return false;
      if (options.force && state.force !== options.force) return false;
    } else if (options.force || options.status) {
      return false;
    }
    return true;
  });
  return options.limit && options.limit > 0 ? filtered.slice(0, options.limit) : filtered;
}

export async function listSan14ScenarioNames(): Promise<string[]> {
  const data = await loadSan14OfficerData();
  return [...data.scenarios];
}

export async function getSan14OfficerRelation(query: string): Promise<San14OfficerRelation | undefined> {
  const officer = await findSan14Officer(query);
  if (!officer) return undefined;
  const data = await loadSan14OfficerData();
  return data.relations.find((relation) => relation.officerId === officer.id);
}

export async function getSan14OfficerRelations(query: string): Promise<San14OfficerRelation[]> {
  const officer = await findSan14Officer(query);
  if (!officer) return [];
  const relation = await getSan14OfficerRelation(officer.id);
  return relation ? [relation] : [];
}

export function resetSan14OfficerDataForTests(): void {
  dataPromise = undefined;
}
