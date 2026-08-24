/// <reference types="node" />
import { createNewGameState, type CharacterSetup } from '@/engine/state/newGame';
import { resolveMissionDeadlines } from '@/engine/missionActions';
import { resolveMonthlySettlement } from '@/engine/monthlySettlement';
import type { GameCommand } from '@/storage/commitKernel';
import type { SaveSlot } from '@/storage/saveManager';
import { commitMonthlySettlement, type MonthlySettlementPorts } from './commitMonthlySettlement';

const setup: CharacterSetup = { 剧本ID:'184',姓名:'张角',性别:'男',年龄:44,身份类型:'君主',阵营:'张角',所在地域:'南皮',据点:['南皮'],武将数:21,主义:'我道',五维:{统率:86,武力:25,智力:88,政治:80,魅力:98},初始危机:'黄巾起事' };
const slot: SaveSlot = { id: 'save-month', name: '月结切片', state: createNewGameState(setup), createdAt: 1, updatedAt: 1, revision: 9 };
const startYear = slot.state.基础信息.年份;
const startMonth = slot.state.基础信息.月份;
const expectedYear = startMonth === 12 ? startYear + 1 : startYear;
const expectedMonth = startMonth === 12 ? 1 : startMonth + 1;
const command: GameCommand = { commandId: 'month-fixed', saveId: slot.id, baseRevision: 9, type: 'calendar.end-month', actor: 'player', source: 'ui', createdAt: 1, payload: { year: startYear, month: startMonth } };
let resolveCalls = 0;
const p: MonthlySettlementPorts = {
  inspect: async () => ({ status: 'new', fingerprint: 'f'.repeat(64) }),
  resolve: (...args) => { resolveCalls += 1; return resolveMonthlySettlement(...args); }, deadlines: resolveMissionDeadlines,
  commit: async (cmd, base, candidate) => ({ status: 'committed', slot: { ...base, state: candidate.state, revision: 10 }, fact: { id: 'receipt', factId: 'fact-10', commandId: cmd.commandId, fingerprint: 'f'.repeat(64), saveId: base.id, baseRevision: 9, resultRevision: 10, commandType: cmd.type, actor: cmd.actor, source: cmd.source, summary: candidate.summary, factType: candidate.factType, factPayload: candidate.factPayload, importance: candidate.importance ?? '常', committedAt: 2 } }), load: async () => undefined,
};
const result = await commitMonthlySettlement(command, slot, p);
const checks: Array<[string, boolean]> = [
  ['月结公式只执行一次', resolveCalls === 1], ['时间与经济同 revision', result.state.基础信息.年份 === expectedYear && result.state.基础信息.月份 === expectedMonth && result.slot.revision === 10 && result.state.经济.储备_石 !== slot.state.经济.储备_石],
  ['时令事件同提交', Object.values(result.state.事件).some((event) => event.类型 === '时令')], ['原状态月份未污染', slot.state.基础信息.月份 === startMonth],
];
const fact = result.commit.fact; const replayPorts: MonthlySettlementPorts = { ...p, inspect: async () => ({ status: 'replayed', fingerprint: fact.fingerprint, fact }), resolve: (...args) => { resolveCalls += 1; return p.resolve(...args); }, load: async () => result.slot };
const beforeReplay = resolveCalls; const replay = await commitMonthlySettlement(command, slot, replayPorts);
checks.push(['重放不重复推进月份', replay.commit.status === 'replayed' && resolveCalls === beforeReplay && replay.state.基础信息.月份 === expectedMonth]);
let failures=0; for(const [name,pass] of checks){console.log(pass?'PASS':'FAIL',name);if(!pass)failures++;} console.log(`\n${checks.length-failures} pass, ${failures} fail`); if(failures)process.exitCode=1;
