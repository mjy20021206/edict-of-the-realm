import assert from 'node:assert/strict';
import { ADVISOR_TOOL_POLICY, applyAdvisorToolPolicy } from './advisorToolPolicy';

assert.equal(ADVISOR_TOOL_POLICY.read_state.capability, 'read');
assert.equal(ADVISOR_TOOL_POLICY.simulate_command.capability, 'simulate');
assert.ok(!Object.values(ADVISOR_TOOL_POLICY).some((tool) => tool.capability === ('commit' as never)));

const enforced = applyAdvisorToolPolicy({
  requested: ['search_memory', 'simulate_command'], required: ['read_state'], hasSimulationCommand: false,
});
assert.deepEqual(enforced.allowed, ['search_memory', 'read_state']);
assert.deepEqual(enforced.blocked, [{ tool: 'simulate_command', reason: '未识别到明确且合法的预演动作。' }]);

const simulation = applyAdvisorToolPolicy({
  requested: ['simulate_command'], required: ['read_state'], hasSimulationCommand: true,
});
assert.deepEqual(simulation.allowed, ['simulate_command', 'read_state']);

console.log('advisorToolPolicy: all pass');
