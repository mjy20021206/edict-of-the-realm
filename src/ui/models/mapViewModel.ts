import { CITIES, FORCE_COLORS, type CityData } from '@/content/cityData';
import { getScenario } from '@/content/scenarios';
import type { GameState } from '@/engine/state/schema';

export type MapCityView = CityData & {
  owner: string;
  color: string;
  isOwned: boolean;
  isCurrent: boolean;
  stats?: {
    population: number;
    commerce: number;
    development: number;
    production: number;
  };
};

export function buildMapCityViews(state: GameState): MapCityView[] {
  const scenario = getScenario(state.基础信息.剧本ID);
  const scenarioOwners = new Map<string, string>();

  for (const force of scenario?.势力 ?? []) {
    for (const city of force.据点) scenarioOwners.set(city, force.名称);
  }

  return CITIES.map((city) => {
    const territory = state.属地[city.名称];
    const owner = territory?.归属阵营 || scenarioOwners.get(city.名称) || city.归属 || '';
    return {
      ...city,
      owner,
      color: owner ? (FORCE_COLORS[owner] ?? '#7c7567') : '#615b50',
      isOwned: Boolean(territory),
      isCurrent: state.主角.所在地域 === city.名称,
      stats: territory ? {
        population: territory._人口,
        commerce: territory.商业值,
        development: territory.开发率,
        production: territory._总产量,
      } : undefined,
    };
  });
}
