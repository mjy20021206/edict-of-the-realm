import { CITIES } from '@/content/cityData';
import { getCitySubLocations } from '@/content/cityGeography';
import { HEX_GRID_COLUMNS, HEX_GRID_ROWS, type HexOffset } from './san14HexMap';

export const CITY_TERRITORY_DRAFT_STORAGE_KEY = 'sgk-rpg.san14-city-territory-draft.v1';
export const CITY_TERRITORY_DRAFT_VERSION = 1 as const;

export type TerritoryUnitKind = 'city' | 'subLocation';

export type TerritoryUnit = {
  id: string;
  name: string;
  cityName: string;
  kind: TerritoryUnitKind;
};

export type CityTerritoryDraft = {
  version: typeof CITY_TERRITORY_DRAFT_VERSION;
  grid: { columns: number; rows: number };
  units: Record<string, HexOffset[]>;
};

export function cityTerritoryUnitId(cityName: string): string {
  return `city:${cityName}`;
}

export function subLocationTerritoryUnitId(cityName: string, locationId: string): string {
  return `sub:${cityName}:${locationId}`;
}

export function passTerritoryUnitId(passName: string): string {
  return `pass:${passName}`;
}

const PASS_PARENT_CITY: Readonly<Record<string, string>> = {
  潼关: '长安',
  武关: '宛',
  虎牢关: '洛阳',
};

export function getTerritoryUnits(): TerritoryUnit[] {
  const cityUnits = CITIES.filter((city) => !city.是关隘).flatMap((city) => [
    { id: cityTerritoryUnitId(city.名称), name: `${city.名称} · 城本体`, cityName: city.名称, kind: 'city' as const },
    ...getCitySubLocations(city.名称).map((location) => ({
      id: subLocationTerritoryUnitId(city.名称, location.id),
      name: location.name,
      cityName: city.名称,
      kind: 'subLocation' as const,
    })),
  ]);
  const passUnits = CITIES.filter((city) => city.是关隘).map((pass) => ({
    id: passTerritoryUnitId(pass.名称),
    name: `${pass.名称} · 关所`,
    cityName: PASS_PARENT_CITY[pass.名称] ?? pass.名称,
    kind: 'subLocation' as const,
  }));
  return [...cityUnits, ...passUnits];
}

export function createEmptyCityTerritoryDraft(): CityTerritoryDraft {
  return {
    version: CITY_TERRITORY_DRAFT_VERSION,
    grid: { columns: HEX_GRID_COLUMNS, rows: HEX_GRID_ROWS },
    units: Object.fromEntries(getTerritoryUnits().map((unit) => [unit.id, []])),
  };
}

export function sanitizeCityTerritoryDraft(value: unknown): CityTerritoryDraft {
  const knownUnits = getTerritoryUnits();
  const rawUnits = value && typeof value === 'object' && !Array.isArray(value)
    ? (value as { units?: unknown }).units
    : undefined;
  const rawRecord = rawUnits && typeof rawUnits === 'object' && !Array.isArray(rawUnits)
    ? rawUnits as Record<string, unknown>
    : {};
  const usedCells = new Set<string>();
  const units: Record<string, HexOffset[]> = {};
  for (const unit of knownUnits) {
    const cells: HexOffset[] = [];
    const rawCells = rawRecord[unit.id];
    if (Array.isArray(rawCells)) {
      for (const rawCell of rawCells) {
        if (!rawCell || typeof rawCell !== 'object' || Array.isArray(rawCell)) continue;
        const candidate = rawCell as { col?: unknown; row?: unknown };
        if (!Number.isInteger(candidate.col) || !Number.isInteger(candidate.row)) continue;
        const col = candidate.col as number;
        const row = candidate.row as number;
        if (col < 0 || col >= HEX_GRID_COLUMNS || row < 0 || row >= HEX_GRID_ROWS) continue;
        const key = `${col}:${row}`;
        if (usedCells.has(key)) continue;
        usedCells.add(key);
        cells.push({ col, row });
      }
    }
    units[unit.id] = cells;
  }
  return {
    version: CITY_TERRITORY_DRAFT_VERSION,
    grid: { columns: HEX_GRID_COLUMNS, rows: HEX_GRID_ROWS },
    units,
  };
}

export function cityTerritoryCells(draft: CityTerritoryDraft, cityName: string): HexOffset[] {
  const keys = new Set<string>();
  const cells: HexOffset[] = [];
  for (const unit of getTerritoryUnits().filter((item) => item.cityName === cityName)) {
    for (const cell of draft.units[unit.id] ?? []) {
      const key = `${cell.col}:${cell.row}`;
      if (keys.has(key)) continue;
      keys.add(key);
      cells.push(cell);
    }
  }
  return cells;
}
