// patch.ts · GameState 的事务式 JSONPatch 应用器
// script 可写确定性数值；llm 仅写叙事状态。任一操作失败，整批回滚。

import { Schema, type GameState } from './schema';

export type JsonPatchOp = 'replace' | 'add' | 'remove' | 'move';
export type PatchActor = 'script' | 'llm';

export interface JsonPatch {
  op: JsonPatchOp;
  path: string;
  value?: unknown;
  from?: string;
}

export interface ApplyPatchOptions {
  actor?: PatchActor;
}

export interface PatchResult {
  newState: GameState;
  errors: string[];
  applied: number;
}

const CONTAINERS = [
  '基础信息', '主角', '武将能力', '经济', '势力', '军事',
  '家族', '内宅', '属地', '人际', '任务', '事件',
] as const;

const FIVE_DIMS = ['统率', '武力', '智力', '政治', '魅力'] as const;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const MAX_PATCHES_PER_BATCH = 64;

const hasOwn = (value: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(value, key);

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function parsePath(path: unknown): string[] | null {
  if (typeof path !== 'string' || !path.startsWith('/') || path.length < 2 || path.endsWith('/') || path.includes('//')) {
    return null;
  }
  const segments = path.slice(1).split('/');
  if (segments.some((segment) => !segment || FORBIDDEN_KEYS.has(segment))) return null;
  return segments;
}

function navigate(obj: unknown, segments: string[]): { parent: Record<string, unknown> | unknown[]; key: string } | null {
  if (segments.length === 0) return null;
  let current: unknown = obj;
  for (let index = 0; index < segments.length - 1; index += 1) {
    if ((!current || typeof current !== 'object') || !hasOwn(current, segments[index])) return null;
    current = (current as Record<string, unknown>)[segments[index]];
  }
  if (!current || typeof current !== 'object') return null;
  return { parent: current as Record<string, unknown> | unknown[], key: segments.at(-1) as string };
}

function pathExists(obj: unknown, segments: string[]): boolean {
  const nav = navigate(obj, segments);
  if (!nav) return false;
  if (Array.isArray(nav.parent)) {
    const index = Number(nav.key);
    return Number.isInteger(index) && index >= 0 && index < nav.parent.length;
  }
  return hasOwn(nav.parent, nav.key);
}

function isAllowedLlmPath(segments: string[], op: JsonPatchOp): boolean {
  const [container, second, third, fourth, fifth, sixth] = segments;
  if (segments.length < 2) return false;

  if (container === '基础信息') {
    return segments.length === 2 && ['时代大势', '当前危机', '天象', '童谣'].includes(second);
  }
  if (container === '主角') {
    if (segments.length === 2) {
      return ['官职', '阵营', '所在地域', '声誉_标题', '声誉_描述'].includes(second);
    }
    return ['功绩', '称号'].includes(second) && segments.length === 3;
  }
  if (container === '经济') {
    return segments.length === 2 && ['钱价', '米价', '经济动态'].includes(second);
  }
  if (container === '势力') {
    return (segments.length === 2 && ['阵营动态', '本阵营评价'].includes(second))
      || (second === '外部阵营评价' && segments.length === 3);
  }
  if (container === '军事') {
    const narrativeFields = ['驻地', '主将', '忠诚状况', '补给状态', '士气', '训练', '装备', '兵马动态', '说明'];
    return second === '兵马' && segments.length === 4 && narrativeFields.includes(fourth);
  }
  if (container === '家族') {
    if (second === '概况') return third === '动态' && segments.length === 3;
    if (second !== '家族子弟' || !third) return false;
    if (segments.length === 3) return ['add', 'remove', 'move'].includes(op);
    return segments.length === 4 && ['姓名', '年龄', '出身', '关系', '动态'].includes(fourth);
  }
  if (container === '内宅') {
    if (second === '子嗣动向') return segments.length === 2;
    if (!['婚配', '子嗣'].includes(second) || !third) return false;
    if (segments.length === 3) return ['add', 'remove', 'move'].includes(op);
    const fields = second === '婚配'
      ? ['对象', '阵营', '性质', '好感', '政治目的']
      : ['姓名', '年龄', '所出', '好感', '职位'];
    return segments.length === 4 && fields.includes(fourth);
  }
  if (container === '属地') {
    if (segments.length === 3) return ['动向', '归属阵营'].includes(third);
    return third === '郡' && segments.length === 5 && ['动向', '归属阵营'].includes(fifth) && Boolean(fourth) && !sixth;
  }
  if (container === '人际') {
    if (!['关系网', '部下'].includes(second) || !third) return false;
    if (segments.length === 3) return ['add', 'remove', 'move'].includes(op);
    const semanticFields = second === '关系网'
      ? ['所在', '好感', '连携适性', '特殊关系', '评价', '阶段', '招募状态']
      : ['官职', '职务', '忠诚', '好感', '连携适性', '特殊关系', '评价'];
    return segments.length === 4 && semanticFields.includes(fourth);
  }
  if (container === '任务' || container === '事件') {
    if (!second) return false;
    if (segments.length === 2) return ['add', 'remove', 'move'].includes(op);
    const fields = container === '任务'
      ? ['任务类型', '难度', '状态', '描述', '发布人', '发布地点', '当前阶段', '进度', '截止时间', '奖励', '惩罚']
      : ['时间', '地点', '类型', '参与者', '摘要', '影响', '后续钩子', '重要度', '更新时间'];
    return segments.length === 3 && fields.includes(third);
  }
  return false;
}

export const StatePolicy = {
  canWrite(actor: PatchActor, op: JsonPatchOp, path: string): boolean {
    const segments = parsePath(path);
    if (!segments || !CONTAINERS.includes(segments[0] as (typeof CONTAINERS)[number])) return false;
    if (actor === 'script') return segments.length >= 2;
    return isAllowedLlmPath(segments, op);
  },
};

function validateNumericValue(path: string[], value: number): string | null {
  if (!Number.isFinite(value)) return '数值必须为有限数';
  const key = path.at(-1);
  if (key && FIVE_DIMS.includes(key as (typeof FIVE_DIMS)[number])) {
    return Number.isInteger(value) && value >= 0 && value <= 100 ? null : '五维必须是 0-100 的整数';
  }
  if (key === '开发率') return value >= 0 && value <= 1 ? null : '开发率必须在 0-1 之间';
  if (key === '好感') return Number.isInteger(value) && value >= -100 && value <= 100 ? null : '好感必须是 -100 到 100 的整数';
  if (['忠诚', '健康'].includes(key ?? '')) {
    return Number.isInteger(value) && value >= 0 && value <= 100 ? null : `${key}必须是 0-100 的整数`;
  }
  if (key === '年龄') return Number.isInteger(value) && value >= 0 && value <= 120 ? null : '年龄必须是 0-120 的整数';
  if (key === '相性') return Number.isInteger(value) && value >= 0 && value <= 150 ? null : '相性必须是 0-150 的整数';
  if (key === '等级') return Number.isInteger(value) && value >= 1 ? null : '等级必须是正整数';
  if (key === '经验') return Number.isInteger(value) && value >= 0 ? null : '经验必须是非负整数';
  return null;
}

function validateValueTree(value: unknown, path: string[], seen = new WeakSet<object>()): string[] {
  if (value === undefined) return [`${path.join('/')} 缺少 value`];
  if (typeof value === 'number') {
    const error = validateNumericValue(path, value);
    return error ? [`${path.join('/')}: ${error}`] : [];
  }
  if (typeof value === 'string') {
    if (path.at(-2) === '阵型' && value !== 'A' && value !== 'B') {
      return [`${path.join('/')}: 阵型只允许 A/B`];
    }
    return [];
  }
  if (value === null || typeof value === 'boolean') return [];
  if (typeof value !== 'object') return [`${path.join('/')}: value 不是可序列化数据`];
  if (seen.has(value)) return [`${path.join('/')}: value 存在循环引用`];
  seen.add(value);

  const errors: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => errors.push(...validateValueTree(item, [...path, String(index)], seen)));
  } else {
    for (const [key, child] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) errors.push(`${path.join('/')}: 禁止键 ${key}`);
      else errors.push(...validateValueTree(child, [...path, key], seen));
    }
    if (path.at(-1) === '五维') {
      const unknown = Object.keys(value).filter((key) => !FIVE_DIMS.includes(key as (typeof FIVE_DIMS)[number]));
      if (unknown.length > 0) errors.push(`${path.join('/')}: 五维包含未知键 ${unknown.join('、')}`);
    }
  }
  seen.delete(value);
  return errors;
}

function validatePath(path: string, label: string): { segments?: string[]; errors: string[] } {
  const segments = parsePath(path);
  if (!segments) return { errors: [`${label}格式非法: ${String(path)}`] };
  if (!CONTAINERS.includes(segments[0] as (typeof CONTAINERS)[number])) {
    return { errors: [`${label}容器非法: ${segments[0]}`] };
  }
  if (segments.length < 2) return { errors: [`${label}不可替换整个顶层容器: ${path}`] };
  return { segments, errors: [] };
}

function validateCompleteLlmRecord(patch: JsonPatch, segments: string[], actor: PatchActor): string[] {
  if (actor !== 'llm' || patch.op !== 'add' || segments.length !== 2 && segments.length !== 3) return [];
  if (!patch.value || typeof patch.value !== 'object' || Array.isArray(patch.value)) return [`${patch.path}: 新记录必须是完整对象`];
  const record = patch.value as Record<string, unknown>;
  let required: string[] = [];
  if (segments[0] === '人际' && segments[1] === '部下') {
    required = ['姓名', '年龄', '官职', '武将能力', '忠诚', '好感', '评价'];
  } else if (segments[0] === '人际' && segments[1] === '关系网') {
    required = ['姓名', '年龄', '所在', '武将能力', '好感', '评价', '阶段', '招募状态'];
  } else if (segments[0] === '任务') {
    required = ['任务类型', '状态', '描述', '当前阶段', '进度'];
  } else if (segments[0] === '事件') {
    required = ['时间', '地点', '类型', '参与者', '摘要', '影响'];
  }
  const missing = required.filter((key) => !hasOwn(record, key));
  if (missing.length > 0) return [`${patch.path}: 新记录缺少 ${missing.join('、')}`];

  if (segments[0] === '人际') {
    const ability = record.武将能力;
    const dimensions = ability && typeof ability === 'object' && !Array.isArray(ability)
      ? (ability as Record<string, unknown>).五维
      : undefined;
    if (!dimensions || typeof dimensions !== 'object' || Array.isArray(dimensions)) {
      return [`${patch.path}: 新人物缺少完整武将能力/五维`];
    }
    const missingDimensions = FIVE_DIMS.filter((key) => !hasOwn(dimensions, key));
    if (missingDimensions.length > 0) return [`${patch.path}: 新人物五维缺少 ${missingDimensions.join('、')}`];
  }
  return [];
}

function validateAllowedLlmRecordKeys(patch: JsonPatch, segments: string[], actor: PatchActor): string[] {
  if (actor !== 'llm' || patch.op !== 'add' || !patch.value || typeof patch.value !== 'object' || Array.isArray(patch.value)) return [];
  const record = patch.value as Record<string, unknown>;
  let allowed: string[] | undefined;
  if (segments[0] === '人际' && segments[1] === '部下' && segments.length === 3) {
    allowed = ['姓名', '性别', '年龄', '官职', '职务', '武将能力', '忠诚', '好感', '连携适性', '特殊关系', '评价'];
  } else if (segments[0] === '人际' && segments[1] === '关系网' && segments.length === 3) {
    allowed = ['姓名', '性别', '年龄', '所在', '武将能力', '好感', '连携适性', '特殊关系', '评价', '阶段', '招募状态'];
  } else if (segments[0] === '任务' && segments.length === 2) {
    allowed = ['任务类型', '难度', '状态', '描述', '发布人', '发布地点', '当前阶段', '进度', '截止时间', '奖励', '惩罚'];
  } else if (segments[0] === '事件' && segments.length === 2) {
    allowed = ['时间', '地点', '类型', '参与者', '摘要', '影响', '后续钩子', '重要度', '更新时间'];
  }
  if (!allowed) return [];
  const unknown = Object.keys(record).filter((key) => !allowed.includes(key));
  return unknown.length > 0 ? [`${patch.path}: 新记录包含未知字段 ${unknown.join('、')}`] : [];
}

function applyOne(draft: GameState, patch: JsonPatch, actor: PatchActor): string[] {
  const target = validatePath(patch.path, 'path ');
  if (!target.segments) return target.errors;
  if (!StatePolicy.canWrite(actor, patch.op, patch.path)) return [`越权写入: ${actor} ${patch.op} ${patch.path}`];

  if (patch.op === 'add' || patch.op === 'replace') {
    const valueErrors = validateValueTree(patch.value, target.segments);
    if (valueErrors.length > 0) return valueErrors;
    const completenessErrors = validateCompleteLlmRecord(patch, target.segments, actor);
    if (completenessErrors.length > 0) return completenessErrors;
    const recordKeyErrors = validateAllowedLlmRecordKeys(patch, target.segments, actor);
    if (recordKeyErrors.length > 0) return recordKeyErrors;
  }

  const nav = navigate(draft, target.segments);
  if (!nav) return [`父路径不存在: ${patch.path}`];

  if (patch.op === 'replace') {
    if (!pathExists(draft, target.segments)) return [`replace 路径不存在: ${patch.path}`];
    if (Array.isArray(nav.parent)) nav.parent[Number(nav.key)] = patch.value;
    else nav.parent[nav.key] = patch.value;
    return [];
  }

  if (patch.op === 'add') {
    if (Array.isArray(nav.parent)) {
      const index = nav.key === '-' ? nav.parent.length : Number(nav.key);
      if (!Number.isInteger(index) || index < 0 || index > nav.parent.length) return [`add 数组下标非法: ${patch.path}`];
      nav.parent.splice(index, 0, patch.value);
    } else {
      if (hasOwn(nav.parent, nav.key)) return [`add 路径已存在，请使用 replace: ${patch.path}`];
      nav.parent[nav.key] = patch.value;
    }
    return [];
  }

  if (patch.op === 'remove') {
    if (!pathExists(draft, target.segments)) return [`remove 路径不存在: ${patch.path}`];
    if (Array.isArray(nav.parent)) nav.parent.splice(Number(nav.key), 1);
    else delete nav.parent[nav.key];
    return [];
  }

  if (patch.op === 'move') {
    if (!patch.from) return ['move 缺少 from'];
    const source = validatePath(patch.from, 'from ');
    if (!source.segments) return source.errors;
    if (!StatePolicy.canWrite(actor, 'remove', patch.from)) return [`越权读取/移除: ${actor} move ${patch.from}`];
    if (patch.path === patch.from || patch.path.startsWith(`${patch.from}/`)) return [`move 目标不可位于来源内部: ${patch.path}`];
    if (!pathExists(draft, source.segments)) return [`move from 不存在: ${patch.from}`];
    if (pathExists(draft, target.segments)) return [`move 目标已存在: ${patch.path}`];

    const sourceNav = navigate(draft, source.segments);
    if (!sourceNav) return [`move from 父路径不存在: ${patch.from}`];
    const moved = Array.isArray(sourceNav.parent)
      ? sourceNav.parent.splice(Number(sourceNav.key), 1)[0]
      : sourceNav.parent[sourceNav.key];
    if (!Array.isArray(sourceNav.parent)) delete sourceNav.parent[sourceNav.key];

    if (Array.isArray(nav.parent)) {
      const index = nav.key === '-' ? nav.parent.length : Number(nav.key);
      if (!Number.isInteger(index) || index < 0 || index > nav.parent.length) return [`move 数组下标非法: ${patch.path}`];
      nav.parent.splice(index, 0, moved);
    } else {
      nav.parent[nav.key] = moved;
    }
    return [];
  }

  return [`未知 op: ${String(patch.op)}`];
}

function deepContains(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true;
  if (Array.isArray(expected)) {
    return Array.isArray(actual)
      && actual.length === expected.length
      && expected.every((value, index) => deepContains(actual[index], value));
  }
  if (!expected || typeof expected !== 'object' || !actual || typeof actual !== 'object' || Array.isArray(actual)) return false;
  return Object.entries(expected).every(([key, value]) => hasOwn(actual, key) && deepContains((actual as Record<string, unknown>)[key], value));
}

function verifySchemaCommit(draft: GameState, parsed: GameState, patches: JsonPatch[]): string[] {
  const errors: string[] = [];
  if (!deepContains(parsed, draft)) errors.push('Schema 改写或丢弃了提交值');
  for (const patch of patches) {
    const removedPath = patch.op === 'remove' ? patch.path : patch.op === 'move' ? patch.from : undefined;
    if (!removedPath) continue;
    const segments = parsePath(removedPath);
    if (segments && !pathExists(draft, segments) && pathExists(parsed, segments)) {
      errors.push(`Schema 恢复了已删除路径: ${removedPath}`);
    }
  }
  return errors;
}

function runTransaction(state: GameState, patches: JsonPatch[], options: ApplyPatchOptions): PatchResult {
  if (!Array.isArray(patches)) return { newState: state, errors: ['patches 必须是数组'], applied: 0 };
  if (patches.length > MAX_PATCHES_PER_BATCH) {
    return { newState: state, errors: [`单批 patch 不得超过 ${MAX_PATCHES_PER_BATCH} 条`], applied: 0 };
  }
  const actor = options.actor ?? 'script';
  const draft = clone(state);
  const errors: string[] = [];

  for (const patch of patches) {
    if (!patch || typeof patch !== 'object') {
      errors.push('patch 必须是对象');
      continue;
    }
    const opErrors = applyOne(draft, patch, actor);
    errors.push(...opErrors);
  }

  if (errors.length > 0) return { newState: state, errors, applied: 0 };
  const parsed = Schema.safeParse(draft);
  if (!parsed.success) {
    return {
      newState: state,
      errors: parsed.error.issues.map((issue) => `Schema ${issue.path.join('/') || 'root'}: ${issue.message}`),
      applied: 0,
    };
  }
  const commitErrors = verifySchemaCommit(draft, parsed.data, patches);
  if (commitErrors.length > 0) return { newState: state, errors: commitErrors, applied: 0 };
  return { newState: parsed.data, errors: [], applied: patches.length };
}

export function applyPatch(state: GameState, patches: JsonPatch[], options: ApplyPatchOptions = {}): PatchResult {
  return runTransaction(state, patches, options);
}

export function validatePatch(state: GameState, patches: JsonPatch[], options: ApplyPatchOptions = {}): string[] {
  return runTransaction(state, patches, options).errors;
}

// 功绩取右10、事件取右20；清理仍由脚本拥有，不走 LLM policy。
export function trimRecordRight(state: GameState): GameState {
  const draft = clone(state);
  const meritKeys = Object.keys(draft.主角.功绩);
  if (meritKeys.length > 10) {
    draft.主角.功绩 = Object.fromEntries(meritKeys.slice(-10).map((key) => [key, draft.主角.功绩[key]]));
  }
  const eventKeys = Object.keys(draft.事件);
  if (eventKeys.length > 20) {
    draft.事件 = Object.fromEntries(eventKeys.slice(-20).map((key) => [key, draft.事件[key]]));
  }
  return draft;
}
