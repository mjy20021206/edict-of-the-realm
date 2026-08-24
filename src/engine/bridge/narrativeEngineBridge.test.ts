import assert from 'node:assert/strict';
import { buildWorldDigest, engineClockFromState, resolveBridge, type EngineClock, type NarrativeTimeClaim } from './narrativeEngineBridge';
import { createNewGameState } from '../state/newGame';
import type { CharacterSetup } from '../state/newGame';

const clock: EngineClock = { year: 184, month: 2, period: '上旬' };
const claim = (overrides: Partial<NarrativeTimeClaim> = {}): NarrativeTimeClaim => ({
  requestedDays: 1,
  minDays: 0,
  maxDays: 2,
  scope: 'local',
  reason: '府内相处',
  ...overrides,
});

const localRequest = { engineClock: clock, pendingNarrativeDays: 0, claim: claim(), mode: 'story-priority' as const, strategySubmitted: false };
const localPending = resolveBridge(localRequest);
assert.equal(localPending.kind, 'awaiting-no-strategy-confirmation');

const localCommit = resolveBridge({ ...localRequest, noStrategyDecision: 'confirm-local' });
assert.equal(localCommit.kind, 'local-facts-only');
assert.equal(localCommit.nextPendingNarrativeDays, 1);
assert.equal(localCommit.engineShouldAdvance, false);

const periodBoundary = resolveBridge({ engineClock: clock, pendingNarrativeDays: 9, claim: claim({ requestedDays: 1, maxDays: 1 }), mode: 'story-priority', strategySubmitted: false, noStrategyDecision: 'confirm-local' });
assert.equal(periodBoundary.kind, 'engine-settlement-required');
assert.equal(periodBoundary.engineClock.period, '上旬');

const regionalClaim = resolveBridge({ engineClock: clock, pendingNarrativeDays: 1, claim: claim({ scope: 'regional' }), mode: 'story-priority', strategySubmitted: false, noStrategyDecision: 'confirm-local' });
assert.equal(regionalClaim.kind, 'engine-settlement-required');

const strategyCommit = resolveBridge({ engineClock: clock, pendingNarrativeDays: 4, claim: claim({ requestedDays: 2 }), mode: 'system-priority', strategySubmitted: true });
assert.equal(strategyCommit.kind, 'engine-settlement-ready');
assert.equal(strategyCommit.nextPendingNarrativeDays, 0);
assert.deepEqual(strategyCommit.nextEngineClock, { year: 184, month: 2, period: '中旬' });

const clamped = resolveBridge({ engineClock: clock, pendingNarrativeDays: 0, claim: claim({ requestedDays: 40, maxDays: 40 }), mode: 'story-priority', strategySubmitted: false, noStrategyDecision: 'confirm-local' });
assert.equal(clamped.acceptedDays, 10);
assert.ok(clamped.warnings.length > 0);

const setup: CharacterSetup = { 剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角', 所在地域: '南皮', 据点: ['南皮'], 武将数: 21, 主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事' };
const state = createNewGameState(setup);
const digest = buildWorldDigest(state, engineClockFromState(state));
assert.equal(digest.title, '天下大事速览');
assert.ok(digest.text.includes('玩家：张角'));
assert.ok(digest.text.includes('本旬记录'));

console.log('narrativeEngineBridge: all pass', { clock: digest.clock, local: localCommit.nextPendingNarrativeDays });
