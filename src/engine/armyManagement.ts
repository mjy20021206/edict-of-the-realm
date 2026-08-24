import { applyPatch, type JsonPatch } from './state/patch';
import type { GameState } from './state/schema';

export type ArmyManagementAction =
  | { type: 'create'; sourceArmy: string; armyName: string; amount: number }
  | { type: 'appoint'; armyName: string; commander: string }
  | { type: 'rename'; armyName: string; nextName: string }
  | { type: 'disband'; armyName: string };

export interface ArmyManagementResult {
  ok: boolean;
  newState: GameState;
  errors: string[];
  applied: number;
  summary: string;
  hook: 'army:create' | 'army:appoint' | 'army:rename' | 'army:disband';
}

const hookFor = (type: ArmyManagementAction['type']) => `army:${type}` as ArmyManagementResult['hook'];
const cleanName = (value: string) => value.trim().replace(/[\\/]/g, '').replace(/\s+/g, ' ').slice(0, 16);
const isSafeName = (value: string) => {
  const trimmed = value.trim();
  return Boolean(trimmed) && trimmed === cleanName(value) && !['__proto__', 'prototype', 'constructor'].includes(trimmed);
};

function fail(state: GameState, action: ArmyManagementAction, message: string): ArmyManagementResult {
  return { ok: false, newState: state, errors: [message], applied: 0, summary: message, hook: hookFor(action.type) };
}

function armyPath(name: string, field?: string) {
  return `/军事/兵马/${name}${field ? `/${field}` : ''}`;
}

function hasCommander(state: GameState, name: string) {
  if (name === state.主角.姓名) return true;
  return Object.values(state.人际.部下).some((person) => (person.姓名 || '') === name);
}

function subordinateKey(state: GameState, name: string) {
  return Object.keys(state.人际.部下).find((personKey) => state.人际.部下[personKey].姓名 === name);
}

function commanderInOtherArmy(state: GameState, name: string, target: string) {
  return Object.entries(state.军事.兵马).find(([armyName, army]) => armyName !== target && army.主将 === name)?.[0];
}

export function resolveArmyManagement(state: GameState, action: ArmyManagementAction): ArmyManagementResult {
  const hook = hookFor(action.type);
  const armies = state.军事.兵马;
  const patches: JsonPatch[] = [];

  if (action.type === 'create') {
    const source = armies[action.sourceArmy];
    const armyName = cleanName(action.armyName);
    if (!source) return fail(state, action, `编制失败：找不到${action.sourceArmy}。`);
    if (!isSafeName(action.armyName) || armyName === action.sourceArmy || armies[armyName]) return fail(state, action, '编制失败：部队名称不合法或已存在。');
    if (!Number.isInteger(action.amount) || action.amount < 100 || action.amount >= source.数量) return fail(state, action, '编制失败：分出兵力须为整数，至少100人且少于原部队。');
    if (state.经济.储备_金 < 20) return fail(state, action, '编制失败：军籍与旗号费用不足20金。');
    patches.push(
      { op: 'replace', path: armyPath(action.sourceArmy, '数量'), value: source.数量 - action.amount },
      { op: 'add', path: armyPath(armyName), value: {
        数量: action.amount, 驻地: source.驻地, 主将: '待任命', 忠诚状况: '待定', 补给状态: source.补给状态 || '尚可',
        士气: source.士气 || '初集', 训练: source.训练 || '初集', 装备: source.装备 || '基础军备', 兵马动态: '新编待命', 说明: `由${action.sourceArmy}分编`,
      } },
      { op: 'replace', path: '/经济/储备_金', value: state.经济.储备_金 - 20 },
    );
    const result = applyPatch(state, patches, { actor: 'script' });
    return { ok: result.errors.length === 0, newState: result.errors.length === 0 ? result.newState : state, errors: result.errors, applied: result.applied, summary: `从${action.sourceArmy}分编${armyName}，新编${action.amount}人，耗金20。`, hook };
  }

  if (action.type === 'appoint') {
    const army = armies[action.armyName];
    const commander = cleanName(action.commander);
    if (!army) return fail(state, action, `任命失败：找不到${action.armyName}。`);
    if (!commander || !hasCommander(state, commander)) return fail(state, action, `任命失败：${commander || '该人物'}不在麾下。`);
    const occupied = commanderInOtherArmy(state, commander, action.armyName);
    if (occupied) return fail(state, action, `任命失败：${commander}已任${occupied}主将。`);
    if (army.主将 === commander) return fail(state, action, `${commander}已经是${action.armyName}主将。`);
    const previousCommanderKey = subordinateKey(state, army.主将);
    patches.push(
      { op: 'replace', path: armyPath(action.armyName, '主将'), value: commander },
      { op: 'replace', path: armyPath(action.armyName, '忠诚状况'), value: commander === state.主角.姓名 ? '亲自统领' : '奉命统军' },
    );
    if (previousCommanderKey) patches.push({ op: 'replace', path: `/人际/部下/${previousCommanderKey}/职务`, value: '' });
    if (commander !== state.主角.姓名) {
      const key = subordinateKey(state, commander);
      if (key) patches.push({ op: 'replace', path: `/人际/部下/${key}/职务`, value: `主将·${action.armyName}` });
    }
    const result = applyPatch(state, patches, { actor: 'script' });
    return { ok: result.errors.length === 0, newState: result.errors.length === 0 ? result.newState : state, errors: result.errors, applied: result.applied, summary: `任命${commander}为${action.armyName}主将。`, hook };
  }

  if (action.type === 'rename') {
    const nextName = cleanName(action.nextName);
    if (!armies[action.armyName]) return fail(state, action, `改名失败：找不到${action.armyName}。`);
    if (action.armyName === '本部') return fail(state, action, '改名失败：本部名称是系统锚点。');
    if (!isSafeName(action.nextName) || nextName === action.armyName || armies[nextName]) return fail(state, action, '改名失败：新名称不合法或已被占用。');
    patches.push({ op: 'move', from: armyPath(action.armyName), path: armyPath(nextName) });
    const commanderKey = subordinateKey(state, armies[action.armyName].主将);
    if (commanderKey) patches.push({ op: 'replace', path: `/人际/部下/${commanderKey}/职务`, value: `主将·${nextName}` });
    const result = applyPatch(state, patches, { actor: 'script' });
    return { ok: result.errors.length === 0, newState: result.errors.length === 0 ? result.newState : state, errors: result.errors, applied: result.applied, summary: `部队${action.armyName}改名为${nextName}。`, hook };
  }

  const army = armies[action.armyName];
  if (!army) return fail(state, action, `解散失败：找不到${action.armyName}。`);
  if (action.armyName === '本部') return fail(state, action, '解散失败：本部不可解散。');
  const headquarters = armies.本部;
  if (!headquarters) return fail(state, action, '解散失败：没有可接收兵力的本部。');
  patches.push(
    { op: 'replace', path: armyPath('本部', '数量'), value: headquarters.数量 + army.数量 },
    { op: 'remove', path: armyPath(action.armyName) },
  );
  const commanderKey = subordinateKey(state, army.主将);
  if (commanderKey) patches.push({ op: 'replace', path: `/人际/部下/${commanderKey}/职务`, value: '' });
  const result = applyPatch(state, patches, { actor: 'script' });
  return { ok: result.errors.length === 0, newState: result.errors.length === 0 ? result.newState : state, errors: result.errors, applied: result.applied, summary: `解散${action.armyName}，${army.数量}人归入本部。`, hook };
}
