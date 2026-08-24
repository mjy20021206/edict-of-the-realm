import {
  createLayout,
  FLAT_TOP,
  offsetToHex,
  HexMap,
  type HexCoord,
  type HexLayout,
} from '@loyalj/hex-world';
import { CITIES } from '@/content/cityData';
import { isLandAtMapPoint, terrainHeightAt } from './worldTerrain';

// The base map uses a 2x2 resolution increase over the first Probe: four
// times as many cells while keeping each cell's physical size unchanged.
export const HEX_GRID_COLUMNS = 112;
export const HEX_GRID_ROWS = 152;
export const HEX_SIZE = 0.22;
export const HEX_ELEVATION_SCALE = 0.24;

export const SAN14_TERRAIN = {
  Plain: 0,
  Forest: 1,
  DenseForest: 2,
  Hill: 3,
  Mountain: 4,
  HighMountain: 5,
  Desert: 6,
  River: 7,
  ShallowWater: 8,
  Ocean: 9,
} as const;

export type San14Terrain = (typeof SAN14_TERRAIN)[keyof typeof SAN14_TERRAIN];
export type HexOffset = { col: number; row: number };
export type HexLayoutOverrides = Record<string, HexOffset>;
export const HEX_LAYOUT_DRAFT_STORAGE_KEY = 'sgk-rpg.san14-hex-layout-draft.v1';

export const SAN14_TERRAIN_DESCRIPTORS = [
  descriptor(SAN14_TERRAIN.Plain, 'plain', '平地', 0x7ba84e),
  descriptor(SAN14_TERRAIN.Forest, 'forest', '森林', 0x3f7a45),
  descriptor(SAN14_TERRAIN.DenseForest, 'dense-forest', '密林', 0x23583a),
  descriptor(SAN14_TERRAIN.Hill, 'hill', '丘陵', 0x96764a),
  descriptor(SAN14_TERRAIN.Mountain, 'mountain', '山地', 0x6c5a3a),
  descriptor(SAN14_TERRAIN.HighMountain, 'high-mountain', '高山', 0x453b2d),
  descriptor(SAN14_TERRAIN.Desert, 'desert', '沙地', 0xd0aa4b),
  descriptor(SAN14_TERRAIN.River, 'river', '河川', 0x3a9eb4, 'water'),
  descriptor(SAN14_TERRAIN.ShallowWater, 'shallow-water', '浅滩', 0x4cabc0, 'water'),
  descriptor(SAN14_TERRAIN.Ocean, 'ocean', '大海', 0x285985, 'water'),
] as const;

export const SAN14_LIQUID_DESCRIPTORS = [{
  id: 'water',
  name: '水域',
  shallowColor: 0x53b7c6,
  deepColor: 0x173d68,
  foamColor: 0xd5e7cd,
  opacity: 0.88,
  waveScale: 0.68,
  flowSpeed: 0.45,
}] as const;

// These are editable seed positions, not historical latitude/longitude. The
// calibration editor snaps replacements to the same odd-row hex coordinate system.
export const INITIAL_CITY_HEX_COORDINATES: Readonly<Record<string, HexOffset>> = Object.freeze(
  Object.fromEntries(CITIES.map((city) => [city.名称, mapPointToHexOffset(city.x, city.y)])),
);

const RIVER_PATHS = [
  [{ x: 18, y: 37 }, { x: 28, y: 39 }, { x: 37, y: 42 }, { x: 46, y: 42 }, { x: 53, y: 39 }, { x: 61, y: 37 }, { x: 69, y: 39 }, { x: 78, y: 44 }],
  [{ x: 24, y: 64 }, { x: 34, y: 66 }, { x: 44, y: 67 }, { x: 52, y: 64 }, { x: 61, y: 63 }, { x: 69, y: 62 }, { x: 77, y: 65 }, { x: 86, y: 61 }],
  [{ x: 31, y: 52 }, { x: 39, y: 54 }, { x: 47, y: 56 }, { x: 52, y: 59 }, { x: 59, y: 62 }],
] as const;

function descriptor(index: number, id: string, name: string, color: number, liquidType?: string) {
  return {
    index,
    id,
    name,
    color,
    ...(liquidType ? { liquidType } : {}),
    texture: { type: 'procedural' as const, noiseFrequency: index === SAN14_TERRAIN.Plain ? 15 : 22 },
    roadCost: index >= SAN14_TERRAIN.Mountain ? 2.6 : index === SAN14_TERRAIN.Hill ? 1.5 : 1,
  };
}

export function createSan14HexLayout(): HexLayout {
  // hex-world's shared odd-row offset is ideal for pointy-top cells, but it
  // shears a flat-top board as rows advance. The visual board uses an
  // even-column offset layout so the outer silhouette stays rectangular while
  // the stable col/row IDs remain unchanged.
  const columnCenters = (HEX_GRID_COLUMNS - 1) * HEX_SIZE * 1.5;
  const rowCenters = (HEX_GRID_ROWS - 0.5) * HEX_SIZE * Math.sqrt(3);
  return createLayout(FLAT_TOP, HEX_SIZE, -columnCenters / 2, -rowCenters / 2);
}

/** Convert a stable col/row ID to a flat-top world position. */
export function hexOffsetToWorld(layout: HexLayout, { col, row }: HexOffset) {
  return {
    x: layout.originX + col * layout.size * 1.5,
    z: layout.originZ + (row + (col & 1) * 0.5) * layout.size * Math.sqrt(3),
  };
}

export function mapPointToHexOffset(x: number, y: number): HexOffset {
  return {
    col: clamp(Math.round((x / 100) * (HEX_GRID_COLUMNS - 1)), 0, HEX_GRID_COLUMNS - 1),
    row: clamp(Math.round((y / 85) * (HEX_GRID_ROWS - 1)), 0, HEX_GRID_ROWS - 1),
  };
}

export function hexOffsetToMapPoint({ col, row }: HexOffset): { x: number; y: number } {
  return {
    x: (col / (HEX_GRID_COLUMNS - 1)) * 100,
    y: (row / (HEX_GRID_ROWS - 1)) * 85,
  };
}

export function getCityHexOffset(cityName: string, overrides?: Readonly<Record<string, HexOffset>>): HexOffset {
  return overrides?.[cityName] ?? INITIAL_CITY_HEX_COORDINATES[cityName] ?? { col: 0, row: 0 };
}

export function sanitizeHexLayoutOverrides(value: unknown): HexLayoutOverrides {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const knownCityNames = new Set(CITIES.map((city) => city.名称));
  const overrides: HexLayoutOverrides = {};
  for (const [cityName, offset] of Object.entries(value)) {
    if (!knownCityNames.has(cityName) || !offset || typeof offset !== 'object' || Array.isArray(offset)) continue;
    const candidate = offset as Partial<HexOffset>;
    const col = candidate.col;
    const row = candidate.row;
    if (typeof col !== 'number' || typeof row !== 'number' || !Number.isInteger(col) || !Number.isInteger(row)) continue;
    if (col < 0 || col >= HEX_GRID_COLUMNS || row < 0 || row >= HEX_GRID_ROWS) continue;
    overrides[cityName] = { col, row };
  }
  return overrides;
}

export function getCityHexCoord(cityName: string, overrides?: Readonly<Record<string, HexOffset>>): HexCoord {
  const offset = getCityHexOffset(cityName, overrides);
  return offsetToHex(offset.col, offset.row);
}

export function getCityHexWorldPosition(cityName: string, overrides?: Readonly<Record<string, HexOffset>>, lift = 0) {
  const position = hexOffsetToWorld(createSan14HexLayout(), getCityHexOffset(cityName, overrides));
  return [position.x, lift, position.z] as const;
}

export function getSubLocationHexOffset(parentCity: string, locationId: string, index: number, overrides?: Readonly<Record<string, HexOffset>>): HexOffset {
  const parent = getCityHexOffset(parentCity, overrides);
  const hash = stableHash(locationId);
  const angle = ((hash % 360) / 180) * Math.PI + index * 2.399963;
  const radius = 2 + ((hash >>> 10) % 3);
  const candidate = {
    col: clamp(parent.col + Math.round(Math.cos(angle) * radius), 0, HEX_GRID_COLUMNS - 1),
    row: clamp(parent.row + Math.round(Math.sin(angle) * radius), 0, HEX_GRID_ROWS - 1),
  };
  const point = hexOffsetToMapPoint(candidate);
  return resolveSan14TerrainAt(point.x, point.y) === SAN14_TERRAIN.Ocean ? parent : candidate;
}

export function resolveSan14TerrainAt(mapX: number, mapY: number): San14Terrain {
  if (!isLandAtMapPoint(mapX, mapY)) return SAN14_TERRAIN.Ocean;
  if (distanceToRiver(mapX, mapY) < 1.05) return SAN14_TERRAIN.River;
  if (mapX < 29 && mapY < 54) return SAN14_TERRAIN.Desert;

  const height = terrainHeightAt(mapX, mapY);
  if (height > 2.05) return SAN14_TERRAIN.HighMountain;
  if (height > 1.45) return SAN14_TERRAIN.Mountain;
  if (height > 0.95) return SAN14_TERRAIN.Hill;
  if (mapY > 56 && mapX > 62) return SAN14_TERRAIN.DenseForest;
  if ((mapY > 52 && mapX > 40) || (mapX > 66 && mapY > 26)) return SAN14_TERRAIN.Forest;
  return SAN14_TERRAIN.Plain;
}

export function createSan14HexMap(): HexMap {
  const map = new HexMap({ width: HEX_GRID_COLUMNS, height: HEX_GRID_ROWS, featureLayerCount: 2 });
  for (let row = 0; row < HEX_GRID_ROWS; row += 1) {
    for (let col = 0; col < HEX_GRID_COLUMNS; col += 1) {
      const point = hexOffsetToMapPoint({ col, row });
      const terrain = resolveSan14TerrainAt(point.x, point.y);
      map.setTerrain(col, row, terrain);
      const elevation = terrain === SAN14_TERRAIN.Ocean
        ? -3
        : Math.max(0, Math.round(terrainHeightAt(point.x, point.y) * 2.5));
      map.setElevation(col, row, elevation);
      if (terrain === SAN14_TERRAIN.Forest || terrain === SAN14_TERRAIN.DenseForest) map.setFeatureLevel(col, row, 0, terrain === SAN14_TERRAIN.DenseForest ? 3 : 2);
      if (terrain === SAN14_TERRAIN.Hill || terrain === SAN14_TERRAIN.Mountain || terrain === SAN14_TERRAIN.HighMountain) map.setFeatureLevel(col, row, 1, 2);
    }
  }
  map.computeWaterSurfaces((terrain) => terrain >= SAN14_TERRAIN.River);
  return map;
}

function distanceToRiver(x: number, y: number): number {
  let closest = Number.POSITIVE_INFINITY;
  for (const path of RIVER_PATHS) {
    for (let index = 0; index < path.length - 1; index += 1) {
      closest = Math.min(closest, pointToSegmentDistance(x, y, path[index], path[index + 1]));
    }
  }
  return closest;
}

function pointToSegmentDistance(x: number, y: number, start: { x: number; y: number }, end: { x: number; y: number }): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const denominator = dx * dx + dy * dy;
  const progress = denominator === 0 ? 0 : clamp(((x - start.x) * dx + (y - start.y) * dy) / denominator, 0, 1);
  return Math.hypot(x - (start.x + dx * progress), y - (start.y + dy * progress));
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
