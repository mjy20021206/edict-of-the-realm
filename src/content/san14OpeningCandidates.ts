import { getScenario } from './scenarios';
import type { OfficerCandidate } from './officerCandidates';
import type { CharacterArchive } from './characterArchive';
import { SAN14_REFERENCE } from './san14Data';
import { getTacticReference } from './san14Reference';
import { findSan14Officer, getSan14OfficerRelation, listSan14Officers, listSan14ScenarioNames, type San14Officer, type San14OfficerRelation, type San14OfficerScenarioState } from './san14Officers';

function scenarioKeyFor(id: string, names: string[]): string | undefined {
  return names.find((name) => name.startsWith(`${id}/`));
}

function locationName(state: San14OfficerScenarioState): string {
  return state.location?.replace(/\(.+\)$/, '').trim() || '未知';
}

function rulerName(state: San14OfficerScenarioState, officer: San14Officer): string {
  const match = state.location?.match(/\((.+)\)$/);
  return state.force === '君' ? match?.[1] ?? officer.name : state.force ?? '在野';
}

function traitDisplay(name: string): { color: '金' | '蓝' | '红'; effect: string } {
  const reference = SAN14_REFERENCE.traits.find((item) => String(item.name ?? '').trim() === name);
  const color = reference?.color === '金' || reference?.color === '红' ? reference.color : '蓝';
  const effect = String(reference?.effect ?? reference?.notes ?? 'SAN14 资料档案');
  return { color, effect };
}

function tacticDisplay(name: string): string {
  return getTacticReference(name)?.effects.join('；') || '暂无详细说明';
}

function toCandidate(officer: San14Officer, state: San14OfficerScenarioState): OfficerCandidate {
  const force = state.status === 'free' ? '在野' : rulerName(state, officer);
  return {
    姓名: officer.name,
    性别: officer.gender === '女' ? '女' : '男',
    出生: officer.birthYear ?? 0,
    登场: officer.debutYear ?? 0,
    死亡: officer.deathYear ?? 0,
    寿命: officer.lifespan ?? 0,
    五维: {
      统率: officer.stats.leadership ?? 0,
      武力: officer.stats.strength ?? 0,
      智力: officer.stats.intelligence ?? 0,
      政治: officer.stats.politics ?? 0,
      魅力: officer.stats.charisma ?? 0,
    },
    主义: typeof officer.doctrine === 'string' ? officer.doctrine : '割据',
    政策: { 名: officer.policies[officer.policies.length - 1] ?? '', Lv: 1 },
    个性: officer.traits.map((name) => ({ 名称: name, 颜色: traitDisplay(name).color, 效果描述: traitDisplay(name).effect })),
    战法: officer.tactics.map((name) => ({ 名称: name, 类型: 'SAN14', 效果描述: tacticDisplay(name) })),
    阵型: Object.fromEntries(officer.formations.map((name) => [name, '—'])),
    都市: locationName(state),
    势力: force,
    势力领袖: force,
  };
}

function toArchive(officer: San14Officer): CharacterArchive {
  const policy = officer.policies.find((name) => /\d$/.test(name)) ?? officer.policies[0] ?? '';
  const policyLevelMatch = policy.match(/(\d+)$/);
  const policyName = policy.replace(/\d+$/, '').trim();
  return {
    姓名: officer.name,
    性别: officer.gender === '女' ? '女' : '男',
    出生: officer.birthYear ?? 0,
    登场: officer.debutYear ?? 0,
    死亡: officer.deathYear ?? 0,
    寿命: officer.lifespan ?? 0,
    五维: {
      统率: officer.stats.leadership ?? 0,
      武力: officer.stats.strength ?? 0,
      智力: officer.stats.intelligence ?? 0,
      政治: officer.stats.politics ?? 0,
      魅力: officer.stats.charisma ?? 0,
    },
    主义: typeof officer.doctrine === 'string' ? officer.doctrine : '割据',
    政策: { 名: policyName, Lv: policyLevelMatch ? Number(policyLevelMatch[1]) : 1 },
    个性: officer.traits.map((name) => ({ 名称: name, 颜色: traitDisplay(name).color, 效果描述: traitDisplay(name).effect })),
    战法: officer.tactics.map((name) => ({ 名称: name, 类型: 'SAN14', 效果描述: tacticDisplay(name) })),
    阵型: Object.fromEntries(officer.formations.map((name) => [name, '—'])),
  };
}

export async function getSan14CharacterArchive(name: string): Promise<CharacterArchive | undefined> {
  const officer = await findSan14Officer(name);
  return officer ? toArchive(officer) : undefined;
}

export async function listSan14RulerRelations(name: string): Promise<Array<{ name: string; relation: string }>> {
  const relation = await getSan14OfficerRelation(name);
  if (!relation) return [];
  return relationItems(relation);
}

function relationItems(relation: San14OfficerRelation): Array<{ name: string; relation: string }> {
  const items: Array<{ name: string; relation: string }> = [];
  const push = (names: string[], label: string) => names.forEach((name) => items.push({ name, relation: label }));
  push(relation.loves, '亲爱');
  push(relation.dislikes, '厌恶');
  push(relation.spouses, '配偶');
  push(relation.sworn, '义兄弟');
  push(relation.father, '父子');
  push(relation.mother, '母子');
  push(relation.links.star, '连携');
  return Array.from(new Map(items.map((item) => [`${item.name}:${item.relation}`, item])).values());
}

export async function listSan14OpeningOfficerCandidates(scenarioId: string): Promise<OfficerCandidate[]> {
  const scenarioKey = scenarioKeyFor(scenarioId, await listSan14ScenarioNames());
  const scenario = getScenario(scenarioId);
  if (!scenarioKey || !scenario) return [];

  const officers = await listSan14Officers({ scenario: scenarioKey });
  return officers
    .filter((officer) => {
      const state = officer.scenarios[scenarioKey];
      if (!state || !['serving', 'free'].includes(state.status)) return false;
      return !(state.status === 'serving' && state.force === '君' && state.location?.endsWith(`(${officer.name})`));
    })
    .map((officer) => toCandidate(officer, officer.scenarios[scenarioKey]!))
    .sort((left, right) => Math.max(...Object.values(right.五维)) - Math.max(...Object.values(left.五维)) || left.姓名.localeCompare(right.姓名, 'zh-CN'));
}
