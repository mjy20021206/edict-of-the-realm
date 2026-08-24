import type { GameState } from '@/engine/state/schema';
import { buildMapCityViews, type MapCityView } from './mapViewModel';

export const MAP_PROBE_CITY_NAMES = ['洛阳', '邺', '陈留'] as const;

export type MapProbeCityName = (typeof MAP_PROBE_CITY_NAMES)[number];
export type MapProbeCityView = MapCityView & { 名称: MapProbeCityName };

export function buildMapProbeCityViews(state: GameState): MapProbeCityView[] {
  const citiesByName = new Map(buildMapCityViews(state).map((city) => [city.名称, city]));

  return MAP_PROBE_CITY_NAMES.flatMap((name) => {
    const city = citiesByName.get(name);
    return city ? [{ ...city, 名称: name }] : [];
  });
}
