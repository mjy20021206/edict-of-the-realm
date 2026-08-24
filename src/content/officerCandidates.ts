import scenarioData from './scenario184.json';
import charactersData from './characters.json';
import type { CharacterArchive } from './characterArchive';

type ScenarioOfficer = { 都市: string; 状态: string; 势力: string; 君主: boolean };
export interface OfficerCandidate extends CharacterArchive {
  都市: string;
  势力: string;
  势力领袖: string;
}

const scenarioKeys: Record<string, string> = { '184': '184/2 黄巾起义' };

export function listOfficerCandidates(scenarioId: string): OfficerCandidate[] {
  const key = scenarioKeys[scenarioId];
  const scenario = (scenarioData as Record<string, Record<string, ScenarioOfficer>>)[key] ?? {};
  const archive = charactersData as unknown as Record<string, CharacterArchive>;
  return Object.entries(scenario)
    .filter(([, item]) => (item.状态 === '属势力' || item.状态 === '在野') && !item.君主)
    .map(([name, item]) => {
      const character = archive[name];
      const garrison = item.都市.match(/^(.+?)\((.+?)\)$/);
      const isFreeOfficer = item.状态 === '在野';
      const force = isFreeOfficer ? '在野' : item.势力 === '守' || item.势力 === '都' ? garrison?.[2] ?? '' : item.势力;
      const city = garrison?.[1] ?? item.都市;
      return character && (isFreeOfficer || archive[force]) ? { ...character, 都市: city, 势力: force, 势力领袖: force } : undefined;
    })
    .filter((item): item is OfficerCandidate => Boolean(item))
    .sort((a, b) => Math.max(...Object.values(b.五维)) - Math.max(...Object.values(a.五维)) || a.姓名.localeCompare(b.姓名, 'zh-CN'));
}
