/// <reference types="node" />
import { createNewGameState, type CharacterSetup } from '@/engine/state/newGame';
import { resolveArmyManagement } from '@/engine/armyManagement';
import { resolveMissionAction } from '@/engine/missionActions';
import type { GameCommand } from '@/storage/commitKernel';
import type { SaveSlot } from '@/storage/saveManager';
import { commitArmyManagement, type ArmyManagementPorts } from './commitArmyManagement';

const setup: CharacterSetup = { 剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角', 所在地域: '南皮', 据点: ['南皮'], 武将数: 21, 主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事' };
const accepted = resolveMissionAction(createNewGameState(setup), '军务_编制先锋', 'accept');
const slot: SaveSlot = { id: 'save-army', name: '编制切片', state: accepted.newState, createdAt: 1, updatedAt: 1, revision: 7 };
const action = { type: 'create' as const, sourceArmy: '本部', armyName: '先锋营', amount: 1000 };
const command: GameCommand = { commandId: 'army-fixed', saveId: slot.id, baseRevision: 7, type: 'army.create', actor: 'player', source: 'ui', createdAt: 1, payload: action };
let resolveCalls = 0;
const p: ArmyManagementPorts = {
  inspect: async () => ({ status: 'new', fingerprint: 'c'.repeat(64) }),
  resolve: (...args) => { resolveCalls += 1; return resolveArmyManagement(...args); },
  commit: async (cmd, base, candidate) => ({ status: 'committed', slot: { ...base, state: candidate.state, revision: 8 }, fact: { id: 'receipt', factId: 'fact-8', commandId: cmd.commandId, fingerprint: 'c'.repeat(64), saveId: base.id, baseRevision: 7, resultRevision: 8, commandType: cmd.type, actor: cmd.actor, source: cmd.source, summary: candidate.summary, factType: candidate.factType, factPayload: candidate.factPayload, importance: '常', committedAt: 2 } }),
  load: async () => undefined,
};
const result = await commitArmyManagement(command, slot, action, p);
const checks: Array<[string, boolean]> = [
  ['编制公式只执行一次', result.ok && resolveCalls === 1],
  ['兵力守恒与扣金同候选', result.ok && result.state.军事.兵马.本部.数量 + result.state.军事.兵马.先锋营.数量 === slot.state.军事.兵马.本部.数量 && result.state.经济.储备_金 === slot.state.经济.储备_金 - 20],
  ['事件与任务同 revision', result.ok && Object.values(result.state.事件).some((event) => event.影响 === '部队编制变化') && result.state.任务.军务_编制先锋.进度 === '1/2'],
  ['原状态未污染', !slot.state.军事.兵马.先锋营 && slot.revision === 7],
];
const fact = result.ok ? result.commit.fact : undefined;
const replayPorts: ArmyManagementPorts = { ...p, inspect: async () => ({ status: 'replayed', fingerprint: fact!.fingerprint, fact: fact! }), resolve: (...args) => { resolveCalls += 1; return p.resolve(...args); }, load: async () => result.ok ? result.slot : undefined };
const beforeReplay = resolveCalls;
const replay = await commitArmyManagement(command, slot, action, replayPorts);
checks.push(['重放不重复分兵扣金', replay.ok && replay.commit.status === 'replayed' && resolveCalls === beforeReplay]);
let failures = 0;
for (const [name, pass] of checks) { console.log(pass ? 'PASS' : 'FAIL', name); if (!pass) failures += 1; }
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
if (failures) process.exitCode = 1;
