import assert from 'node:assert/strict';
import { createInitialState } from '@/engine/state/initialState';
import { simulateAgentCommand } from './agentSimulation';

const state = createInitialState();
state.经济.储备_金 = 500;
state.经济.储备_石 = 500;
state.属地.洛阳 = { _户数: 1000, _人口: 10000, _耕地面积: 1000, _亩产: 2, _总产量: 2000, 商业值: 300, 开发率: 0.4, 动向: '', 归属阵营: state.势力.阵营名, 郡: {} };
const before = JSON.stringify(state);

const simulated = simulateAgentCommand({ state, expectedRevision: 4, command: { type: 'dev', actionId: 'develop', cityName: '洛阳' } });
assert.equal(simulated.status, 'simulated');
assert.equal(simulated.expectedRevision, 4);
assert.equal(simulated.resourceDelta.gold, -100);
assert.equal(simulated.stateUnchanged, false);
assert.equal(JSON.stringify(state), before);

const stale = simulateAgentCommand({ state, expectedRevision: 4, currentRevision: 5, command: { type: 'dev', actionId: 'develop', cityName: '洛阳' } });
assert.equal(stale.status, 'rejected');
assert.ok(stale.errors[0]?.includes('REVISION_CONFLICT'));
assert.equal(stale.stateUnchanged, true);
assert.ok(simulated.warnings[0].includes('只读预演'));

const rejected = simulateAgentCommand({ state, expectedRevision: 4, command: { type: 'dev', actionId: 'conscript', cityName: '许昌' } });
assert.equal(rejected.status, 'rejected');
assert.ok(rejected.errors.length > 0);
assert.equal(rejected.candidateChanges.length, 0);
assert.equal(JSON.stringify(state), before);

console.log('agentSimulation: all pass');
