import { createInitialState } from '@/engine/state/initialState';

export function createLegacySaveV0(): unknown {
  const state = createInitialState();
  state.主角.姓名 = '旧档测试君主';
  return {
    id: 'legacy-save-v0',
    name: '旧版无版本周目',
    state,
    history: [{ role: 'assistant', content: '旧档开场' }],
    createdAt: 100,
    updatedAt: 200,
    revision: 3,
  };
}
