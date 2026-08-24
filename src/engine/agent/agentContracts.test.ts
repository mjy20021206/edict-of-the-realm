import assert from 'node:assert/strict';
import { AGENT_CONTRACT_VERSION, AGENT_TOOL_CAPABILITIES, mayCommitAgentTool } from './agentContracts';

assert.equal(typeof AGENT_CONTRACT_VERSION, 'string');
assert.equal(AGENT_TOOL_CAPABILITIES.read_state, 'read');
assert.equal(AGENT_TOOL_CAPABILITIES.commit_confirmed_command, 'commit');
assert.equal(mayCommitAgentTool('commit_confirmed_command', false), false);
assert.equal(mayCommitAgentTool('commit_confirmed_command', true), true);
assert.equal(mayCommitAgentTool('read_state', true), false);

console.log('agentContracts: all pass');
