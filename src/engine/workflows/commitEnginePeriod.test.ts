import assert from 'node:assert/strict';
import { createNewGameState, type CharacterSetup } from '@/engine/state/newGame';
import type { SaveSlot } from '@/storage/saveManager';
import type { GameCommand } from '@/storage/commitKernel';
import { resolveEnginePeriod } from '@/engine/enginePeriodSettlement';
import { commitEnginePeriod } from './commitEnginePeriod';

const setup: CharacterSetup = {
  剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角', 所在地域: '南皮', 据点: ['南皮'], 武将数: 21,
  主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事',
};
const slot: SaveSlot = { id: 'save-period', name: '旬结', state: createNewGameState(setup), createdAt: 1, updatedAt: 1, revision: 0 };
const command: GameCommand = { commandId: 'period-1', saveId: slot.id, baseRevision: 0, type: 'calendar.end-period', actor: 'player', source: 'ui', createdAt: 1, payload: { period: '上旬' } };

let persisted: SaveSlot | undefined;
const result = await commitEnginePeriod(command, slot, {
  inspect: async () => ({ status: 'new', fingerprint: 'period-fingerprint' }),
  resolve: resolveEnginePeriod,
  commit: async (_command, base, candidate) => {
    persisted = { ...base, state: candidate.state, revision: base.revision + 1 };
    return {
      status: 'committed',
      slot: persisted,
      fact: {
        id: 'fact-1', factId: 'fact-1', commandId: command.commandId, fingerprint: 'period-fingerprint', saveId: slot.id,
        baseRevision: 0, resultRevision: 1, commandType: command.type, actor: command.actor, source: command.source,
        summary: candidate.summary, factType: candidate.factType, factPayload: candidate.factPayload, importance: '常', committedAt: 1,
      },
    };
  },
  load: async () => persisted,
});
assert.equal(result.state.基础信息.日期, 11);
assert.equal(result.slot.revision, 1);
assert.equal(result.commit.status, 'committed');
console.log('commitEnginePeriod: all pass', result.summary);
