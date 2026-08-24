import type { GameState } from '@/engine/state/schema';

export const PEOPLE_SORT_KEYS = ['统率', '武力', '智力', '政治', '魅力'] as const;

export type PeopleSortKey = (typeof PEOPLE_SORT_KEYS)[number];
export type PeoplePresence = 'onScene' | 'offScene';
export type PersonRecordKind = 'protagonist' | 'subordinate' | 'relationship';

export type PersonViewModel = {
  id: string;
  name: string;
  factionLeader: string;
  presence: PeoplePresence;
  recordKind: PersonRecordKind;
  location: string;
  role: string;
  assessment: string;
  recruitment: string;
  stats: Record<PeopleSortKey, number>;
  ability: {
    ideology: string;
    policy: { name: string; level: number };
    traits: Array<{ name: string; color: '金' | '蓝' | '红'; description: string }>;
    tactics: Array<{ name: string; type: string; description: string }>;
    formations: Record<string, string>;
  };
};

const UNKNOWN_FACTION = '未记录';

function text(value: unknown, fallback = ''): string {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || fallback;
}

function optionalFaction(value: unknown): string {
  if (!value || typeof value !== 'object') return UNKNOWN_FACTION;
  const record = value as Record<string, unknown>;
  return text(record.势力 ?? record.阵营 ?? record.君主, UNKNOWN_FACTION);
}

function statsOf(value: GameState['武将能力']['五维']): Record<PeopleSortKey, number> {
  return {
    统率: value.统率,
    武力: value.武力,
    智力: value.智力,
    政治: value.政治,
    魅力: value.魅力,
  };
}

function abilityOf(value: GameState['武将能力']): PersonViewModel['ability'] {
  return {
    ideology: value.主义,
    policy: { name: value.政策.名, level: value.政策.Lv },
    traits: value.个性.map((trait) => ({ name: trait.名称, color: trait.颜色, description: trait.效果描述 })),
    tactics: value.战法.map((tactic) => ({ name: tactic.名称, type: tactic.类型, description: tactic.效果描述 })),
    formations: value.阵型,
  };
}

/**
 * Converts persisted game facts into a read-only people projection.
 * “在场” is intentionally limited to the protagonist and current subordinates;
 * relationship records remain “离场” until another domain workflow promotes them.
 */
export function createPeopleViewModel(state: GameState): PersonViewModel[] {
  const activeFactionLeader = text(state.势力.阵营领袖, text(state.主角.阵营, UNKNOWN_FACTION));
  const people: PersonViewModel[] = [{
    id: `protagonist:${state.主角.姓名}`,
    name: state.主角.姓名,
    factionLeader: activeFactionLeader,
    presence: 'onScene',
    recordKind: 'protagonist',
    location: state.主角.所在地域,
    role: state.主角.官职,
    assessment: state.主角.身份类型,
    recruitment: '当前扮演',
    stats: statsOf(state.武将能力.五维),
    ability: abilityOf(state.武将能力),
  }];

  for (const [key, officer] of Object.entries(state.人际.部下)) {
    people.push({
      id: `subordinate:${key}`,
      name: text(officer.姓名, key),
      factionLeader: optionalFaction(officer) === UNKNOWN_FACTION ? activeFactionLeader : optionalFaction(officer),
      presence: 'onScene',
      recordKind: 'subordinate',
      location: state.主角.所在地域,
      role: text(officer.职务, text(officer.官职, '部下')),
      assessment: text(officer.评价, '未记评语'),
      recruitment: '已招募',
      stats: statsOf(officer.武将能力.五维),
      ability: abilityOf(officer.武将能力),
    });
  }

  const onSceneNames = new Set(people.map((person) => person.name));
  for (const [key, relationship] of Object.entries(state.人际.关系网)) {
    const name = text(relationship.姓名, key);
    if (onSceneNames.has(name)) continue;
    people.push({
      id: `relationship:${key}`,
      name,
      factionLeader: optionalFaction(relationship),
      presence: 'offScene',
      recordKind: 'relationship',
      location: text(relationship.所在, '未知'),
      role: text(relationship.阶段, '关系网人物'),
      assessment: text(relationship.评价, '未记评语'),
      recruitment: relationship.招募状态,
      stats: statsOf(relationship.武将能力.五维),
      ability: abilityOf(relationship.武将能力),
    });
  }

  return people;
}

export function peopleFactionOptions(people: readonly PersonViewModel[]): string[] {
  return [UNKNOWN_FACTION, ...new Set(people.map((person) => person.factionLeader).filter((faction) => faction !== UNKNOWN_FACTION))];
}

export function filterAndSortPeople(
  people: readonly PersonViewModel[],
  options: { presence: PeoplePresence; query: string; factionLeader: string | '全部'; sortKey: PeopleSortKey },
): PersonViewModel[] {
  const query = options.query.trim().toLocaleLowerCase();
  return people
    .filter((person) => person.presence === options.presence)
    .filter((person) => options.factionLeader === '全部' || person.factionLeader === options.factionLeader)
    .filter((person) => !query || `${person.name} ${person.role} ${person.location} ${person.assessment}`.toLocaleLowerCase().includes(query))
    .slice()
    .sort((left, right) => right.stats[options.sortKey] - left.stats[options.sortKey] || left.name.localeCompare(right.name, 'zh-Hans-CN'));
}
