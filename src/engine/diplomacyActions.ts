import { getScenario } from '@/content/scenarios';
import { applyPatch, type JsonPatch } from './state/patch';
import type { GameState } from './state/schema';

export type DiplomacyActionId = 'envoy' | 'gift' | 'alliance' | 'breakAlliance';
export interface DiplomacyResult {
  ok: boolean; newState: GameState; errors: string[]; applied: number; summary: string;
  hook: `diplomacy:${DiplomacyActionId}`;
}

export const DIPLOMACY_ACTIONS = [
  { id: 'envoy', 名称: '遣使修好', 描述: '派出使者陈说利害，关系 +10。', cost: '金 30' },
  { id: 'gift', 名称: '馈赠粮秣', 描述: '赠予粮秣示好，关系 +20。', cost: '石 300' },
  { id: 'alliance', 名称: '缔结盟约', 描述: '关系达到友好后结盟十二个月。', cost: '金 100' },
  { id: 'breakAlliance', 名称: '撕毁盟约', 描述: '主动毁盟，关系降至警戒。', cost: '无' },
] as const;

function relationStatus(value: number): '敌对' | '警戒' | '中立' | '友好' {
  if (value <= -60) return '敌对';
  if (value < -10) return '警戒';
  if (value >= 50) return '友好';
  return '中立';
}

export function resolveDiplomacyAction(state: GameState, target: string, actionId: DiplomacyActionId): DiplomacyResult {
  const hook = `diplomacy:${actionId}` as const;
  const scenario = getScenario(state.基础信息.剧本ID);
  if (!scenario?.势力.some((force) => force.名称 === target) || target === state.势力.阵营名) {
    return { ok: false, newState: state, errors: ['目标势力无效'], applied: 0, summary: '外交目标无效。', hook };
  }
  const relation = state.势力.外交关系[target] ?? { 关系值: 0, 状态: '中立' as const, 盟约剩余月数: 0, 最近往来: '' };
  const path = `/势力/外交关系/${target}`;
  const op: JsonPatch['op'] = state.势力.外交关系[target] ? 'replace' : 'add';
  const patches: JsonPatch[] = [];
  let summary = '';
  if (actionId === 'envoy') {
    if (state.经济.储备_金 < 30) return { ok: false, newState: state, errors: ['金不足'], applied: 0, summary: '金不足，无法遣使。', hook };
    const value = Math.min(100, relation.关系值 + 10);
    patches.push({ op: 'replace', path: '/经济/储备_金', value: state.经济.储备_金 - 30 }, { op, path, value: { ...relation, 关系值: value, 状态: relation.状态 === '同盟' ? '同盟' : relationStatus(value), 最近往来: '遣使修好' } });
    summary = `使者抵达${target}，双方关系升至${value}。耗金30。`;
  } else if (actionId === 'gift') {
    if (state.经济.储备_石 < 300) return { ok: false, newState: state, errors: ['石不足'], applied: 0, summary: '粮秣不足，无法馈赠。', hook };
    const value = Math.min(100, relation.关系值 + 20);
    patches.push({ op: 'replace', path: '/经济/储备_石', value: state.经济.储备_石 - 300 }, { op, path, value: { ...relation, 关系值: value, 状态: relation.状态 === '同盟' ? '同盟' : relationStatus(value), 最近往来: '馈赠粮秣' } });
    summary = `馈赠${target}粮秣，双方关系升至${value}。耗石300。`;
  } else if (actionId === 'alliance') {
    if (relation.状态 === '同盟') return { ok: false, newState: state, errors: ['已经结盟'], applied: 0, summary: `与${target}已是盟友。`, hook };
    if (relation.关系值 < 50) return { ok: false, newState: state, errors: ['关系不足'], applied: 0, summary: `与${target}的关系尚未达到友好。`, hook };
    if (state.经济.储备_金 < 100) return { ok: false, newState: state, errors: ['金不足'], applied: 0, summary: '金不足，无法筹办盟誓。', hook };
    patches.push({ op: 'replace', path: '/经济/储备_金', value: state.经济.储备_金 - 100 }, { op, path, value: { ...relation, 状态: '同盟', 盟约剩余月数: 12, 最近往来: '缔结盟约' } });
    summary = `与${target}缔结十二个月盟约。耗金100。`;
  } else {
    if (relation.状态 !== '同盟') return { ok: false, newState: state, errors: ['尚未结盟'], applied: 0, summary: `与${target}并无盟约可毁。`, hook };
    patches.push({ op, path, value: { ...relation, 关系值: -30, 状态: '警戒', 盟约剩余月数: 0, 最近往来: '主动毁盟' } });
    summary = `主动撕毁与${target}的盟约，双方转为警戒。`;
  }
  const result = applyPatch(state, patches, { actor: 'script' });
  return { ok: result.errors.length === 0, newState: result.errors.length === 0 ? result.newState : state, errors: result.errors, applied: result.applied, summary, hook };
}
