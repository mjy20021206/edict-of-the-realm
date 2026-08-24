// initialState.ts · 初始状态工厂
// schema.default 已对齐 源/世界书/[initvar]变量初始化.md，parse({}) 即得完整 12 容器
// 184年2月黄巾之乱开局

import { Schema, type GameState } from './schema';

export function createInitialState(): GameState {
  return Schema.parse({});
}
