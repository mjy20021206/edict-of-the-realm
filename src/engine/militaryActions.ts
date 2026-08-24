import { applyPatch, type JsonPatch } from './state/patch';
import type { GameState } from './state/schema';

export type MilitaryActionId = 'reorganize' | 'resupply' | 'drill' | 'prepare';

export interface MilitaryActionDef {
  id: MilitaryActionId;
  名称: string;
  描述: string;
  hook: `military:${MilitaryActionId}`;
}

export interface MilitaryActionAvailability {
  enabled: boolean;
  reason: string;
  金: number;
  石: number;
  costText: string;
}

export interface ArmyReadiness {
  value: number;
  label: '涣散' | '整顿' | '可战' | '精锐';
}

export interface MilitaryActionResult {
  ok: boolean;
  newState: GameState;
  errors: string[];
  applied: number;
  summary: string;
  hook: `military:${MilitaryActionId}`;
}

export const MILITARY_ACTIONS: MilitaryActionDef[] = [
  { id: 'reorganize', 名称: '整编', 描述: '校点军籍与器械，使部伍齐备。', hook: 'military:reorganize' },
  { id: 'resupply', 名称: '补给', 描述: '按一旬军粮基线补足本部辎重。', hook: 'military:resupply' },
  { id: 'drill', 名称: '训练', 描述: '操练阵列，提升训练与士气。', hook: 'military:drill' },
  { id: 'prepare', 名称: '出征准备', 描述: '装车点将，使部队进入出征待命。', hook: 'military:prepare' },
];

const MORALE_SCORE: Record<string, number> = {
  低落: 15, 动摇: 30, 初集: 40, 可用: 50, 平稳: 60, 齐整: 72, 高昂: 82, 精练: 90, 锐利: 100,
};
const TRAINING_SCORE: Record<string, number> = {
  未整: 10, 初集: 25, 可用: 42, 普通: 60, 齐整: 75, 精练: 90, 锐利: 100,
};
const SUPPLY_SCORE: Record<string, number> = { 匮乏: 10, 吃紧: 30, 尚可: 55, 充足: 80, 丰足: 100 };

const moraleNext: Record<string, string> = {
  '': '初集', 低落: '动摇', 动摇: '初集', 初集: '平稳', 可用: '平稳', 平稳: '高昂', 齐整: '高昂', 高昂: '锐利', 精练: '锐利', 锐利: '锐利',
};
const trainingNext: Record<string, string> = {
  '': '初集', 未整: '初集', 初集: '可用', 可用: '普通', 普通: '齐整', 齐整: '精练', 精练: '锐利', 锐利: '锐利',
};
const supplyNext: Record<string, string> = {
  '': '尚可', 匮乏: '吃紧', 吃紧: '尚可', 尚可: '充足', 充足: '丰足', 丰足: '丰足',
};

const score = (table: Record<string, number>, value: string, fallback: number) => table[value] ?? fallback;
const gearScore = (equipment: string) => {
  if (!equipment) return 10;
  if (equipment.includes('齐备')) return 90;
  if (equipment.includes('基础')) return 60;
  return 65;
};

export function getArmyReadiness(army: GameState['军事']['兵马'][string]): ArmyReadiness {
  const value = Math.round(
    score(MORALE_SCORE, army.士气, 45) * 0.3
    + score(TRAINING_SCORE, army.训练, 40) * 0.3
    + score(SUPPLY_SCORE, army.补给状态, 45) * 0.25
    + gearScore(army.装备) * 0.15,
  );
  const label = value >= 85 ? '精锐' : value >= 65 ? '可战' : value >= 40 ? '整顿' : '涣散';
  return { value, label };
}

function costs(state: GameState, actionId: MilitaryActionId, armyName: string) {
  const troops = state.军事.兵马[armyName]?.数量 ?? 0;
  switch (actionId) {
    case 'reorganize': return { 金: 40, 石: 0 };
    case 'resupply': return { 金: 0, 石: Math.max(100, Math.ceil(troops / 30)) };
    case 'drill': return { 金: 30 + Math.ceil(troops / 1000) * 5, 石: 0 };
    case 'prepare': return { 金: 20, 石: Math.max(150, Math.ceil(troops / 20)) };
  }
}

export function getMilitaryActionAvailability(
  state: GameState,
  actionId: MilitaryActionId,
  armyName = '本部',
): MilitaryActionAvailability {
  const army = state.军事.兵马[armyName];
  const cost = costs(state, actionId, armyName);
  const costText = [cost.金 > 0 ? `金 ${cost.金}` : '', cost.石 > 0 ? `石 ${cost.石}` : ''].filter(Boolean).join(' · ') || '无';
  if (!army || army.数量 <= 0) return { enabled: false, reason: `${armyName}尚未成军`, ...cost, costText };
  if (state.经济.储备_金 < cost.金) return { enabled: false, reason: `金不足 ${cost.金}`, ...cost, costText };
  if (state.经济.储备_石 < cost.石) return { enabled: false, reason: `石不足 ${cost.石}`, ...cost, costText };

  if (actionId === 'reorganize' && army.装备 === '军械齐备' && army.兵马动态 === '整编完成') {
    return { enabled: false, reason: '本部已经完成整编', ...cost, costText };
  }
  if (actionId === 'resupply' && army.补给状态 === '丰足') {
    return { enabled: false, reason: '辎重已经丰足', ...cost, costText };
  }
  if (actionId === 'drill' && army.训练 === '锐利' && army.士气 === '锐利') {
    return { enabled: false, reason: '训练与士气已至上限', ...cost, costText };
  }
  if (actionId === 'prepare') {
    if (army.兵马动态 === '出征待命') return { enabled: false, reason: '本部已经出征待命', ...cost, costText };
    if (score(TRAINING_SCORE, army.训练, 40) < 60) return { enabled: false, reason: '训练至少达到普通', ...cost, costText };
    if (score(SUPPLY_SCORE, army.补给状态, 45) < 80) return { enabled: false, reason: '补给至少达到充足', ...cost, costText };
    if (gearScore(army.装备) < 50) return { enabled: false, reason: '需先完成军械整编', ...cost, costText };
  }
  return { enabled: true, reason: '可以执行', ...cost, costText };
}

export function resolveMilitaryAction(
  state: GameState,
  actionId: MilitaryActionId,
  armyName = '本部',
): MilitaryActionResult {
  const definition = MILITARY_ACTIONS.find((action) => action.id === actionId);
  const hook = `military:${actionId}` as const;
  if (!definition) return { ok: false, newState: state, errors: ['未知军务动作'], applied: 0, summary: '未知军务动作。', hook };

  const army = state.军事.兵马[armyName];
  const availability = getMilitaryActionAvailability(state, actionId, armyName);
  if (!army || !availability.enabled) {
    return { ok: false, newState: state, errors: [availability.reason], applied: 0, summary: `${definition.名称}未执行：${availability.reason}。`, hook };
  }

  const basePath = `/军事/兵马/${armyName}`;
  const patches: JsonPatch[] = [];
  let summary = '';

  if (availability.金 > 0) patches.push({ op: 'replace', path: '/经济/储备_金', value: state.经济.储备_金 - availability.金 });
  if (availability.石 > 0) patches.push({ op: 'replace', path: '/经济/储备_石', value: state.经济.储备_石 - availability.石 });

  if (actionId === 'reorganize') {
    patches.push(
      { op: 'replace', path: `${basePath}/装备`, value: '军械齐备' },
      { op: 'replace', path: `${basePath}/兵马动态`, value: '整编完成' },
    );
    summary = `${armyName}校点军籍、整修军械，部伍整编完成。耗金${availability.金}。`;
  } else if (actionId === 'resupply') {
    const nextSupply = supplyNext[army.补给状态] ?? '尚可';
    patches.push(
      { op: 'replace', path: `${basePath}/补给状态`, value: nextSupply },
      { op: 'replace', path: `${basePath}/兵马动态`, value: '辎重入营' },
    );
    summary = `${armyName}补入一旬辎重，补给升至${nextSupply}。耗石${availability.石}。`;
  } else if (actionId === 'drill') {
    const nextMorale = moraleNext[army.士气] ?? '平稳';
    const nextTraining = trainingNext[army.训练] ?? '普通';
    patches.push(
      { op: 'replace', path: `${basePath}/士气`, value: nextMorale },
      { op: 'replace', path: `${basePath}/训练`, value: nextTraining },
      { op: 'replace', path: `${basePath}/兵马动态`, value: '校场操练' },
    );
    summary = `${armyName}完成一轮操练，士气${nextMorale}、训练${nextTraining}。耗金${availability.金}。`;
  } else {
    const nextMorale = moraleNext[army.士气] ?? '高昂';
    patches.push(
      { op: 'replace', path: `${basePath}/士气`, value: nextMorale },
      { op: 'replace', path: `${basePath}/兵马动态`, value: '出征待命' },
    );
    summary = `${armyName}装车点将，已进入出征待命。耗金${availability.金}、石${availability.石}。`;
  }

  const result = applyPatch(state, patches, { actor: 'script' });
  return {
    ok: result.errors.length === 0,
    newState: result.errors.length === 0 ? result.newState : state,
    errors: result.errors,
    applied: result.applied,
    summary,
    hook: definition.hook,
  };
}
