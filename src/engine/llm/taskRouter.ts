// taskRouter.ts · 任务路由
// 学 chronicles ApiTaskId：不同任务用不同模型/温度
// 比喻：剧团里不同角色找不同演员。主叙述要会讲故事(创意/温度高/流式)，
// 状态解析要会算账(严谨/温度0/不流式)。路由表就是"角色->演员"的排班表。
//
// 9 路任务：MVP 先实装 4 路（mainNarrative/stateWriteback/quickInteraction/opening），
// 其余 5 路占位（用默认配置），Day3-6 逐步激活。

import type { ApiConfig, TaskId, TaskRoute } from './types';

// 默认路由表：configId='default' 表示用配置列表里的第一个
export const DEFAULT_ROUTES: Record<TaskId, TaskRoute> = {
  mainNarrative:    { configId: 'default', temperature: 0.8, stream: true },
  stateWriteback:   { configId: 'default', temperature: 0,   stream: false },
  quickInteraction: { configId: 'default', temperature: 0.6, stream: true,  maxOutputTokens: 1024 },
  opening:          { configId: 'default', temperature: 0.9, stream: true },
  characterCreator: { configId: 'default', temperature: 0.3, stream: false },
  combatResolve:    { configId: 'default', temperature: 0.2, stream: false },
  loreSummary:      { configId: 'default', temperature: 0.4, stream: false },
  embellish:        { configId: 'default', temperature: 0.7, stream: false },
  summarize:        { configId: 'default', temperature: 0.3, stream: false },
};

// 解析路由：用户自定义覆盖默认
export function resolveRoute(
  taskId: TaskId,
  customRoutes?: Partial<Record<TaskId, TaskRoute>>,
): TaskRoute {
  return customRoutes?.[taskId] ?? DEFAULT_ROUTES[taskId];
}

// 按 configId 找配置：'default' 取第一个，否则按 id 匹配
export function resolveConfig(
  route: TaskRoute,
  configs: ApiConfig[],
  fallback: ApiConfig,
): ApiConfig {
  if (route.configId === 'default') {
    return configs[0] ?? fallback;
  }
  return configs.find((c) => c.id === route.configId) ?? fallback;
}

// 9 路任务清单（设置页表格渲染用）
export const TASK_LIST: { id: TaskId; label: string; desc: string }[] = [
  { id: 'mainNarrative', label: '主叙述', desc: '主线剧情推进，流式输出，温度较高求创意' },
  { id: 'stateWriteback', label: '状态回写', desc: '额外模型解析模式，从正文提取 JSONPatch，温度0求确定' },
  { id: 'quickInteraction', label: '快速交互', desc: '短回复场景如闲聊/确认' },
  { id: 'opening', label: '开局生成', desc: '剧本开局叙述' },
  { id: 'characterCreator', label: '创角判定', desc: '主角属性生成/校验' },
  { id: 'combatResolve', label: '战斗结算', desc: '战斗结果叙述' },
  { id: 'loreSummary', label: 'Lore摘要', desc: '人物档案摘要压缩' },
  { id: 'embellish', label: '润色', desc: '文本润色' },
  { id: 'summarize', label: '历史压缩', desc: '对话历史摘要，控上下文长度' },
];
