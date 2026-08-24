/// <reference types="node" />

import { createNewGameState, type CharacterSetup } from '@/engine/state/newGame';
import { resolveMilitaryAction } from '@/engine/militaryActions';
import { resolveMissionAction } from '@/engine/missionActions';
import type { GameCommand } from '@/storage/commitKernel';
import type { SaveSlot } from '@/storage/saveManager';
import { commitMilitaryAction, type MilitaryCommandPorts } from './commitMilitaryAction';

const setup: CharacterSetup = { 剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角', 所在地域: '南皮', 据点: ['南皮'], 武将数: 21, 主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事' };
const accepted = resolveMissionAction(createNewGameState(setup), '军务_整军待发', 'accept');
const slot: SaveSlot = { id: 'save-military', name: '军务切片', state: accepted.newState, createdAt: 1, updatedAt: 1, revision: 2 };
const command: GameCommand = { commandId: 'mil-fixed', saveId: slot.id, baseRevision: 2, type: 'military.reorganize', actor: 'player', source: 'ui', createdAt: 10, payload: { actionId: 'reorganize', armyName: '本部' } };
let resolveCalls = 0;
let candidateState = slot.state;
const ports: MilitaryCommandPorts = {
  inspect: async () => ({ status: 'new', fingerprint: 'b'.repeat(64) }),
  resolve: (...args) => { resolveCalls += 1; return resolveMilitaryAction(...args); },
  commit: async (cmd, base, candidate) => {
    candidateState = candidate.state;
    const fact = { id: `${base.id}#command-${cmd.commandId}`, factId: `${base.id}#fact-3`, commandId: cmd.commandId, fingerprint: 'b'.repeat(64), saveId: base.id, baseRevision: 2, resultRevision: 3, commandType: cmd.type, actor: cmd.actor, source: cmd.source, summary: candidate.summary, factType: candidate.factType, factPayload: candidate.factPayload, importance: '常' as const, committedAt: 20 };
    return { status: 'committed' as const, slot: { ...base, state: candidate.state, revision: 3 }, fact };
  },
  load: async () => undefined,
};

const checks: Array<[string, boolean]> = [];
const result = await commitMilitaryAction(command, slot, 'reorganize', '本部', ports);
checks.push(['军务公式只执行一次', result.ok && resolveCalls === 1]);
checks.push(['资源与军械进入同一候选', candidateState.经济.储备_金 === slot.state.经济.储备_金 - 40 && candidateState.军事.兵马.本部.装备 === '军械齐备']);
checks.push(['事件与任务同 revision', result.ok && Object.values(result.state.事件).some((event) => event.类型 === '军务') && result.state.任务.军务_整军待发.进度 === '1/3']);
checks.push(['ACK 后返回新 revision', result.ok && result.slot.revision === 3]);
checks.push(['原状态保持不变', slot.revision === 2 && slot.state.军事.兵马.本部.装备 !== '军械齐备']);

const replayFact = result.ok ? result.commit.fact : undefined;
const replayPorts: MilitaryCommandPorts = { ...ports, inspect: async () => ({ status: 'replayed', fingerprint: replayFact!.fingerprint, fact: replayFact! }), resolve: (...args) => { resolveCalls += 1; return ports.resolve(...args); }, load: async () => result.ok ? result.slot : undefined };
const callsBeforeReplay = resolveCalls;
const replay = await commitMilitaryAction(command, slot, 'reorganize', '本部', replayPorts);
checks.push(['幂等重放不重复执行公式', replay.ok && replay.commit.status === 'replayed' && resolveCalls === callsBeforeReplay]);

let failures = 0;
for (const [name, passed] of checks) { console.log(passed ? 'PASS' : 'FAIL', name); if (!passed) failures += 1; }
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
if (failures > 0) process.exitCode = 1;
