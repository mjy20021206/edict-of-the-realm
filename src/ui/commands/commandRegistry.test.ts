import assert from 'node:assert/strict';
import { CommandRegistry, CommandRegistryError } from './commandRegistry';

const registry = new CommandRegistry<{ ready: boolean; source: string }>();
let handledBy = '';
const unregister = registry.register({
  id: 'advisor.open', label: '军师助手',
  available: (context) => context.ready || '请先进入已保存的周目。',
  handler: (context) => { handledBy = context.source; return 'opened'; },
});

assert.equal(await registry.availability('advisor.open', { ready: true, source: 'hub' }), true);
assert.equal(await registry.dispatch<string>('advisor.open', { ready: true, source: 'hub' }), 'opened');
assert.equal(handledBy, 'hub');
await assert.rejects(() => registry.dispatch('advisor.open', { ready: false, source: 'orb' }), (error: unknown) => error instanceof CommandRegistryError && error.message.includes('已保存'));
assert.throws(() => registry.register({ id: 'advisor.open', label: '重复', handler: () => {} }), CommandRegistryError);
unregister();
assert.equal(registry.has('advisor.open'), false);
await assert.rejects(() => registry.dispatch('advisor.open', { ready: true, source: 'hub' }), CommandRegistryError);

console.log('commandRegistry: 6 passed');

