/// <reference types="node" />

import { createInitialState } from '@/engine/state/initialState';
import { resolveDevAction } from '@/engine/devActions';
import { commitDevAction, type DevCommandPorts } from './commitDevAction';
import type { GameCommand } from '@/storage/commitKernel';
import type { SaveSlot } from '@/storage/saveManager';

const state = createInitialState();
state.主角.姓名 = '测试主';
state.属地.洛阳 = { _户数: 5000, _人口: 20000, _耕地面积: 1000, _亩产: 3, _总产量: 3000, 商业值: 500, 开发率: 0.5, 动向: '', 归属阵营: '测试', 郡: {} };
const slot: SaveSlot = { id: 'save-dev', name: '内政切片', state, createdAt: 1, updatedAt: 1, revision: 2 };
const command: GameCommand = {
  commandId: 'dev-fixed', saveId: slot.id, baseRevision: 2,
  type: 'development.inspect', actor: 'player', source: 'ui', createdAt: 10,
  payload: { actionId: 'inspect', cityName: '洛阳' },
};
let passed = 0;
let failed = 0;
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log(`PASS ${name}`); }
  else { failed += 1; console.error(`FAIL ${name}`); }
}

let resolveCalls = 0;
let committedState = state;
const ports: DevCommandPorts = {
  inspect: async () => ({ status: 'new', fingerprint: 'a'.repeat(64) }),
  resolve: (...args) => {
    resolveCalls += 1;
    return resolveDevAction(...args);
  },
  commit: async (cmd, base, candidate) => {
    committedState = candidate.state;
    const fact = {
      id: `${base.id}#command-${cmd.commandId}`, factId: `${base.id}#fact-3`, commandId: cmd.commandId,
      fingerprint: 'a'.repeat(64), saveId: base.id, baseRevision: 2, resultRevision: 3,
      commandType: cmd.type, actor: cmd.actor, source: cmd.source, summary: candidate.summary,
      factType: candidate.factType, factPayload: candidate.factPayload, importance: '常' as const, committedAt: 20,
    };
    return { status: 'committed', slot: { ...base, state: candidate.state, revision: 3 }, fact };
  },
  load: async () => undefined,
};

const result = await commitDevAction(command, slot, 'inspect', '洛阳', ports);
check('内政公式只执行一次', result.ok && resolveCalls === 1);
check('公式结果进入提交候选', committedState.属地.洛阳.开发率 > 0.5);
check('事件与内政结果同 revision', result.ok && Object.values(result.state.事件).some((event) => event.摘要.includes('视察洛阳')));
check('ACK 后返回新 revision', result.ok && result.slot.revision === 3 && result.commit.fact.commandId === 'dev-fixed');
check('原状态保持不变', slot.revision === 2 && slot.state.属地.洛阳.开发率 === 0.5);

const replayFact = result.ok ? result.commit.fact : undefined;
const replayPorts: DevCommandPorts = {
  ...ports,
  inspect: async () => ({ status: 'replayed', fingerprint: replayFact!.fingerprint, fact: replayFact! }),
  resolve: (...args) => { resolveCalls += 1; return ports.resolve(...args); },
  load: async () => result.ok ? result.slot : undefined,
};
const callsBeforeReplay = resolveCalls;
const replay = await commitDevAction(command, slot, 'inspect', '洛阳', replayPorts);
check('幂等重放不重复执行公式', replay.ok && replay.commit.status === 'replayed' && resolveCalls === callsBeforeReplay);

console.log(`\n${passed} pass, ${failed} fail`);
if (failed > 0) process.exitCode = 1;
