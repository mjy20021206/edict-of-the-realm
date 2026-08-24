import { resolveArmyManagement, type ArmyManagementAction } from '@/engine/armyManagement';
import { advanceMissionsForHook } from '@/engine/missionActions';
import { commitCandidate, inspectCommandReceipt, type GameCommand } from '@/storage/commitKernel';
import { loadGame, type SaveSlot } from '@/storage/saveManager';

const ports = { inspect: inspectCommandReceipt, resolve: resolveArmyManagement, commit: commitCandidate, load: loadGame };
export type ArmyManagementPorts = typeof ports;

export async function commitArmyManagement(command: GameCommand, slot: SaveSlot, action: ArmyManagementAction, p: ArmyManagementPorts = ports) {
  const admission = await p.inspect(command);
  if (admission.status === 'replayed') {
    const current = await p.load(command.saveId);
    if (!current) throw new Error(`命令 ${command.commandId} 已提交，但周目不存在`);
    return { ok: true as const, summary: admission.fact.summary, state: current.state, slot: current, commit: { status: 'replayed' as const, slot: current, fact: admission.fact } };
  }
  const result = p.resolve(slot.state, action);
  if (!result.ok || result.applied === 0) return { ok: false as const, summary: result.summary, state: slot.state, slot };
  const eventId = `${result.newState.基础信息.年份}${result.newState.基础信息.月份}${result.hook}${Object.keys(result.newState.事件).length + 1}`;
  result.newState.事件[eventId] = { 时间: `${result.newState.基础信息.年份}年${result.newState.基础信息.月份}月`, 地点: result.newState.主角.所在地域, 类型: '军务', 参与者: result.newState.主角.姓名, 摘要: result.summary, 影响: '部队编制变化', 后续钩子: '', 重要度: '常', 更新时间: new Date().toISOString() };
  const progress = advanceMissionsForHook(result.newState, result.hook);
  const state = progress.ok ? progress.newState : result.newState;
  const summary = [result.summary, ...progress.summaries].join('；');
  const commit = await p.commit(command, slot, { state, summary, factType: 'army-management', factPayload: { action, hook: result.hook, missionHooks: progress.summaries } });
  return { ok: true as const, summary, state: commit.slot.state, slot: commit.slot, commit };
}
