/// <reference types="node" />
import { createNewGameState, type CharacterSetup } from '@/engine/state/newGame';
import { resolveMissionAction } from '@/engine/missionActions';
import type { GameCommand } from '@/storage/commitKernel';
import type { SaveSlot } from '@/storage/saveManager';
import { commitMissionAction, type MissionCommandPorts } from './commitMissionAction';

const setup: CharacterSetup = { 剧本ID:'184',姓名:'张角',性别:'男',年龄:44,身份类型:'君主',阵营:'张角',所在地域:'南皮',据点:['南皮'],武将数:21,主义:'我道',五维:{统率:86,武力:25,智力:88,政治:80,魅力:98},初始危机:'黄巾起事' };
let ready = resolveMissionAction(createNewGameState(setup), '军务_整军待发', 'accept').newState;
ready = resolveMissionAction(ready, '军务_整军待发', 'advance', 3).newState;
const slot: SaveSlot = { id: 'save-mission', name: '任务切片', state: ready, createdAt: 1, updatedAt: 1, revision: 5 };
const command: GameCommand = { commandId: 'mission-fixed', saveId: slot.id, baseRevision: 5, type: 'mission.complete', actor: 'player', source: 'ui', createdAt: 1, payload: { taskId: '军务_整军待发', action: 'complete' } };
let resolveCalls = 0;
const p: MissionCommandPorts = {
  inspect: async () => ({ status: 'new', fingerprint: 'e'.repeat(64) }),
  resolve: (...args) => { resolveCalls += 1; return resolveMissionAction(...args); },
  commit: async (cmd, base, candidate) => ({ status: 'committed', slot: { ...base, state: candidate.state, revision: 6 }, fact: { id: 'receipt', factId: 'fact-6', commandId: cmd.commandId, fingerprint: 'e'.repeat(64), saveId: base.id, baseRevision: 5, resultRevision: 6, commandType: cmd.type, actor: cmd.actor, source: cmd.source, summary: candidate.summary, factType: candidate.factType, factPayload: candidate.factPayload, importance: candidate.importance ?? '常', committedAt: 2 } }),
  load: async () => undefined,
};
const beforeGold = slot.state.经济.储备_金;
const result = await commitMissionAction(command, slot, '军务_整军待发', 'complete', p);
const checks: Array<[string, boolean]> = [
  ['任务公式只执行一次', result.ok && resolveCalls === 1],
  ['奖励与已结算同候选', result.ok && result.state.经济.储备_金 > beforeGold && result.state.任务.军务_整军待发._规则.已结算 && result.state.任务.军务_整军待发.状态 === '已完成'],
  ['任务事件与 revision 同提交', result.ok && Object.values(result.state.事件).some((event) => event.类型 === '任务') && result.slot.revision === 6],
  ['原状态未领取奖励', slot.state.经济.储备_金 === beforeGold && !slot.state.任务.军务_整军待发._规则.已结算],
];
const fact = result.ok ? result.commit.fact : undefined;
const replayPorts: MissionCommandPorts = { ...p, inspect: async () => ({ status: 'replayed', fingerprint: fact!.fingerprint, fact: fact! }), resolve: (...args) => { resolveCalls += 1; return p.resolve(...args); }, load: async () => result.ok ? result.slot : undefined };
const beforeReplay = resolveCalls;
const replay = await commitMissionAction(command, slot, '军务_整军待发', 'complete', replayPorts);
checks.push(['重放不重复领取奖励', replay.ok && replay.commit.status === 'replayed' && resolveCalls === beforeReplay]);
let failures = 0; for (const [name, pass] of checks) { console.log(pass ? 'PASS' : 'FAIL', name); if (!pass) failures += 1; }
console.log(`\n${checks.length - failures} pass, ${failures} fail`); if (failures) process.exitCode = 1;
