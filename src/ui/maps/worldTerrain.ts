import type { CityData } from '@/content/cityData';
import type { CitySubLocation } from '@/content/cityGeography';

export const WORLD_WIDTH = 25;
export const WORLD_DEPTH = 21.25;
export const SEA_LEVEL = 0;
export const COAST_BASE = -0.72;

export type MapPoint = { x: number; y: number };
export type WorldPoint = [number, number, number];
export type PositionedSubLocation = CitySubLocation & MapPoint & { position: WorldPoint };

const LAND_OUTLINE: MapPoint[] = [
  { x: 89, y: 6 }, { x: 96, y: 11 }, { x: 93, y: 20 }, { x: 82, y: 27 },
  { x: 82, y: 35 }, { x: 90, y: 44 }, { x: 87, y: 55 }, { x: 92, y: 63 },
  { x: 86, y: 74 }, { x: 78, y: 80 }, { x: 66, y: 86 }, { x: 51, y: 88 },
  { x: 39, y: 87 }, { x: 28, y: 85 }, { x: 18, y: 83 }, { x: 13, y: 75 },
  { x: 17, y: 67 }, { x: 13, y: 59 }, { x: 7, y: 51 }, { x: 10, y: 42 },
  { x: 3, y: 35 }, { x: 5, y: 28 }, { x: 18, y: 24 }, { x: 29, y: 28 },
  { x: 38, y: 24 }, { x: 48, y: 17 }, { x: 61, y: 14 }, { x: 74, y: 8 },
];

const RIVERS: ReadonlyArray<{ id: string; name: string; points: readonly MapPoint[] }> = [
  { id: 'yellow-river', name: '黄河', points: [
    { x: 18, y: 37 }, { x: 28, y: 39 }, { x: 37, y: 42 }, { x: 46, y: 42 },
    { x: 53, y: 39 }, { x: 61, y: 37 }, { x: 69, y: 39 }, { x: 78, y: 44 },
  ] },
  { id: 'yangtze-river', name: '长江', points: [
    { x: 24, y: 64 }, { x: 34, y: 66 }, { x: 44, y: 67 }, { x: 52, y: 64 },
    { x: 61, y: 63 }, { x: 69, y: 62 }, { x: 77, y: 65 }, { x: 86, y: 61 },
  ] },
  { id: 'han-river', name: '汉水', points: [
    { x: 31, y: 52 }, { x: 39, y: 54 }, { x: 47, y: 56 }, { x: 52, y: 59 }, { x: 59, y: 62 },
  ] },
];

export const MAJOR_RIVERS = RIVERS.map((river) => ({
  ...river,
  worldPoints: river.points.map((point) => mapToWorld(point.x, point.y, terrainHeightAt(point.x, point.y) + 0.045)),
}));

function pointInPolygon(point: MapPoint, polygon: readonly MapPoint[]): boolean {
  let inside = false;
  for (let current = 0, previous = polygon.length - 1; current < polygon.length; previous = current, current += 1) {
    const a = polygon[current];
    const b = polygon[previous];
    const intersects = ((a.y > point.y) !== (b.y > point.y))
      && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function isLandAtMapPoint(x: number, y: number): boolean {
  return pointInPolygon({ x, y }, LAND_OUTLINE);
}

function noise(x: number, y: number): number {
  return Math.sin(x * 0.37 + y * 0.11) * 0.5 + Math.sin(x * 0.13 - y * 0.29) * 0.32 + Math.cos((x + y) * 0.21) * 0.18;
}

function gaussian(x: number, y: number, centerX: number, centerY: number, radiusX: number, radiusY: number): number {
  const dx = (x - centerX) / radiusX;
  const dy = (y - centerY) / radiusY;
  return Math.exp(-(dx * dx + dy * dy));
}

export function terrainHeightAt(x: number, y: number): number {
  const westPlateau = Math.max(0, (42 - x) / 42) * 1.25;
  const southwest = gaussian(x, y, 24, 70, 18, 20) * 1.25;
  const northernRidge = gaussian(x, y, 54, 19, 25, 7) * 1.15;
  const southeastHills = gaussian(x, y, 76, 69, 16, 18) * 0.7;
  const centralPlain = gaussian(x, y, 60, 45, 22, 18) * 0.62;
  const sichuanBasin = gaussian(x, y, 28, 62, 8, 8) * 0.72;
  return Math.max(0.16, 0.34 + westPlateau + southwest + northernRidge + southeastHills - centralPlain - sichuanBasin + noise(x, y) * 0.18);
}

export function mapToWorld(x: number, y: number, height = terrainHeightAt(x, y)): WorldPoint {
  return [((x - 50) / 100) * WORLD_WIDTH, height, ((y - 42.5) / 85) * WORLD_DEPTH];
}

export function terrainColorAt(x: number, y: number, height = terrainHeightAt(x, y)): [number, number, number] {
  if (x < 28 && y < 54) return [0.43, 0.31, 0.12];
  if (height > 1.65) return [0.32, 0.27, 0.14];
  if (height > 1.05) return [0.27, 0.38, 0.16];
  if (y > 57 && x > 52) return [0.17, 0.42, 0.21];
  return [0.34, 0.48, 0.18];
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function positionSubLocations(city: CityData, locations: readonly CitySubLocation[]): PositionedSubLocation[] {
  return locations.map((location, index) => {
    const hash = stableHash(location.id);
    const angle = ((hash % 360) / 180) * Math.PI + index * 2.39996;
    const radius = 1.5 + ((hash >>> 8) % 150) / 100;
    let x = city.x + Math.cos(angle) * radius;
    let y = city.y + Math.sin(angle) * radius * 0.78;
    if (!isLandAtMapPoint(x, y)) {
      x = city.x + (x - city.x) * 0.35;
      y = city.y + (y - city.y) * 0.35;
    }
    return { ...location, x, y, position: mapToWorld(x, y, terrainHeightAt(x, y) + 0.07) };
  });
}

export function buildStrategicRoutes(cities: readonly CityData[]): Array<[string, string]> {
  const routes = new Set<string>();
  for (const city of cities.filter((entry) => !entry.是关隘)) {
    const nearest = cities
      .filter((candidate) => candidate.名称 !== city.名称)
      .map((candidate) => ({ candidate, distance: Math.hypot(candidate.x - city.x, candidate.y - city.y) }))
      .filter(({ distance }) => distance <= 13)
      .sort((left, right) => left.distance - right.distance)
      .slice(0, 2);
    for (const { candidate } of nearest) routes.add([city.名称, candidate.名称].sort().join('|'));
  }
  return [...routes].map((route) => route.split('|') as [string, string]);
}
