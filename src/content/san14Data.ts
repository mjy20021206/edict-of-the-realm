import generated from './generated/san14Reference.generated.json';

export interface San14Formation {
  name: string;
  description: string | null;
  type: string | null;
  cost: string | number | null;
  ranged: string | number | null;
  width3: number | null;
  width5: number | null;
  mobility: number | null;
  armyAttack: number | null;
  defense: number | null;
  siege: number | null;
  breach: number | null;
}

export interface San14Terrain {
  name: string;
  fire: string | number | null;
  march: string | number | null;
  notes: string | null;
  mobilityCost: number | string | null;
}

export interface San14ReferenceData {
  manifest: {
    source: string;
    sourcePath: string;
    sourceSha256: string;
    sourceBytes: number;
    contractVersion: number;
    sheets: Record<string, { rows: number; populatedRows: number; status: 'available' | 'unavailable' }>;
  };
  formations: San14Formation[];
  terrain: San14Terrain[];
  facilities: Array<Record<string, unknown>>;
  traits: Array<Record<string, unknown>>;
  tactics: Array<Record<string, unknown>>;
  policies: Array<Record<string, unknown>>;
  doctrines: { types: Array<Record<string, unknown>>; levels: Array<Record<string, unknown>>; experienceNotes: string[] };
  trade: Array<Record<string, unknown>>;
  items: Array<Record<string, unknown>>;
}

export const SAN14_REFERENCE = generated as San14ReferenceData;

export function findSan14Formation(name: string): San14Formation | undefined {
  const normalized = name.replace(/（.*）$/, '').replace(/\s*Lv?\d+$/iu, '').trim();
  return SAN14_REFERENCE.formations.find((formation) => formation.name === normalized);
}

export function findSan14Terrain(name: string): San14Terrain | undefined {
  return SAN14_REFERENCE.terrain.find((terrain) => terrain.name === name.trim());
}

export function san14SourceIsComplete(): boolean {
  return SAN14_REFERENCE.manifest.sourceSha256.length === 64
    && SAN14_REFERENCE.manifest.sourceBytes > 0
    && SAN14_REFERENCE.manifest.contractVersion === 1;
}
