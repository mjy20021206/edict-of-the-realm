import { resolveMilitaryAction, type MilitaryActionId, type MilitaryActionResult } from '@/engine/militaryActions';
import { advanceMissionsForHook } from '@/engine/missionActions';
import type { GameState } from '@/engine/state/schema';
import { commitCandidate, inspectCommandReceipt, type CommitResult, type GameCommand } from '@/storage/commitKernel';
import { loadGame, type SaveSlot } from '@/storage/saveManager';

export type MilitaryCommandResult =
  | { ok: false; summary: string; state: GameState; slot: SaveSlot }
  | { ok: true; summary: string; state: GameState; slot: SaveSlot; commit: CommitResult };

export type MilitaryCommandPorts = {
  inspect: typeof inspectCommandReceipt;
  resolve: typeof resolveMilitaryAction;
  commit: typeof commitCandidate;
  load: typeof loadGame;
};

const defaultPorts: MilitaryCommandPorts = { inspect: inspectCommandReceipt, resolve: resolveMilitaryAction, commit: commitCandidate, load: loadGame };

function appendMilitaryEvent(state: GameState, result: MilitaryActionResult, actionId: MilitaryActionId, armyName: string): void {
  const eventPrefix = `${state.基础信息.年份}${state.基础信息.月份}military${actionId}`;
  let eventSequence = Object.keys(state.事件).length + 1;
  while (`${eventPrefix}${eventSequence}` in state.事件) eventSequence += 1;
  state.事件[`${eventPrefix}${eventSequence}`] = {
    时间: `${state.基础信息.年份}年${state.基础信息.月份}月`,
    地点: state.军事.兵马[armyName]?.驻地 || state.主角.所在地域,
    类型: '军务', 参与者: state.主角.姓名,
    摘要: result.summary, 影响: `${armyName}战备变化`, 后续钩子: '', 重要度: '常',
    更新时间: new Date().toISOString(),
  };
}

export async function commitMilitaryAction(
  command: GameCommand,
  slot: SaveSlot,
  actionId: MilitaryActionId,
  armyName = '本部',
  ports: MilitaryCommandPorts = defaultPorts,
): Promise<MilitaryCommandResult> {
  const admission = await ports.inspect(command);
  if (admission.status === 'replayed') {
    const current = await ports.load(command.saveId);
    if (!current) throw new Error(`命令 ${command.commandId} 已提交，但周目 ${command.saveId} 不存在`);
    return { ok: true, summary: admission.fact.summary, state: current.state, slot: current, commit: { status: 'replayed', slot: current, fact: admission.fact } };
  }

  const result = ports.resolve(slot.state, actionId, armyName);
  if (!result.ok || result.applied === 0) return { ok: false, summary: result.summary, state: slot.state, slot };

  appendMilitaryEvent(result.newState, result, actionId, armyName);
  const missionProgress = advanceMissionsForHook(result.newState, result.hook);
  const nextState = missionProgress.ok ? missionProgress.newState : result.newState;
  const summary = [result.summary, ...missionProgress.summaries].join('；');
  const commit = await ports.commit(command, slot, {
    state: nextState,
    summary,
    factType: 'military',
    factPayload: { actionId, armyName, hook: result.hook, missionHooks: missionProgress.summaries },
  });
  return { ok: true, summary, state: commit.slot.state, slot: commit.slot, commit };
}
