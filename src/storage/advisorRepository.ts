import { dbDelete, dbGet, dbPut } from './indexeddb';

export const ADVISOR_PROFILE_VERSION = 1;
export const ADVISOR_SESSION_VERSION = 1;

export type AdvisorChannel = 'task' | 'qa';
export type AdvisorModelSource = 'inherit-main' | 'server-gateway';

export interface AdvisorProfile {
  version: typeof ADVISOR_PROFILE_VERSION;
  enabled: boolean;
  modelSource: AdvisorModelSource;
  taskPlaceholder: string;
  qaPlaceholder: string;
  taskSystemPrompt: string;
  taskResearchPrompt: string;
  taskPlanningPrompt: string;
  taskActionPrompt: string;
  qaSystemPrompt: string;
  qaShowRecentReports: boolean;
  qaRecentReportCount: number;
  updatedAt: number;
}

export interface AdvisorChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export interface AdvisorSession {
  version: typeof ADVISOR_SESSION_VERSION;
  saveId: string;
  taskMessages: AdvisorChatMessage[];
  qaMessages: AdvisorChatMessage[];
  updatedAt: number;
}

const PROFILE_KEY = 'advisor:profile';
const SESSION_KEY = (saveId: string) => `advisor:session:${saveId}`;
const MAX_MESSAGES = 80;

const taskSystemPrompt = '你是任务型军师助手。先理解玩家目标，再查询必要的实时状态、记忆、世界书与资料；最后给出可执行的待办、选项和下一步。严禁越过玩家直接提交军令。';
const qaSystemPrompt = '你是答疑型军师助手。回答设定、系统、策略与剧情理解问题；优先清楚简洁，不确定时明确说明信息边界；不替玩家修改数据或执行动作。';

export function defaultAdvisorProfile(): AdvisorProfile {
  return {
    version: ADVISOR_PROFILE_VERSION,
    enabled: true,
    modelSource: 'inherit-main',
    taskPlaceholder: '告诉军师你想完成的事务……',
    qaPlaceholder: '向军师询问设定、系统或策略……',
    taskSystemPrompt,
    taskResearchPrompt: '进入查阅阶段：只读取与任务直接相关的当前状态、历史记忆、世界书和 SAN14 资料。',
    taskPlanningPrompt: '进入规划阶段：输出待办清单、可选路线、风险与需要玩家确认的事项。',
    taskActionPrompt: '进入行动建议阶段：如需改变正式状态，只能生成等待玩家确认的军令提案。',
    qaSystemPrompt,
    qaShowRecentReports: true,
    qaRecentReportCount: 3,
    updatedAt: 0,
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function text(value: unknown, fallback: string, max = 12_000): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;
}

function bounded(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

function normalizeMessages(value: unknown): AdvisorChatMessage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    const message = record(item);
    const content = typeof message.content === 'string' ? message.content.trim().slice(0, 12_000) : '';
    if (!content || (message.role !== 'user' && message.role !== 'assistant')) return [];
    return [{
      id: typeof message.id === 'string' && message.id ? message.id.slice(0, 160) : `recovered-${index}`,
      role: message.role as AdvisorChatMessage['role'],
      content,
      createdAt: bounded(message.createdAt, 0, 0, Number.MAX_SAFE_INTEGER),
    }];
  }).slice(-MAX_MESSAGES);
}

export function normalizeAdvisorProfile(value: unknown): AdvisorProfile {
  const fallback = defaultAdvisorProfile();
  const root = record(value);
  return {
    version: ADVISOR_PROFILE_VERSION,
    enabled: typeof root.enabled === 'boolean' ? root.enabled : fallback.enabled,
    modelSource: root.modelSource === 'server-gateway' ? 'server-gateway' : 'inherit-main',
    taskPlaceholder: text(root.taskPlaceholder, fallback.taskPlaceholder, 240),
    qaPlaceholder: text(root.qaPlaceholder, fallback.qaPlaceholder, 240),
    taskSystemPrompt: text(root.taskSystemPrompt, fallback.taskSystemPrompt),
    taskResearchPrompt: text(root.taskResearchPrompt, fallback.taskResearchPrompt),
    taskPlanningPrompt: text(root.taskPlanningPrompt, fallback.taskPlanningPrompt),
    taskActionPrompt: text(root.taskActionPrompt, fallback.taskActionPrompt),
    qaSystemPrompt: text(root.qaSystemPrompt, fallback.qaSystemPrompt),
    qaShowRecentReports: typeof root.qaShowRecentReports === 'boolean' ? root.qaShowRecentReports : fallback.qaShowRecentReports,
    qaRecentReportCount: bounded(root.qaRecentReportCount, fallback.qaRecentReportCount, 0, 10),
    updatedAt: bounded(root.updatedAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

export function defaultAdvisorSession(saveId: string): AdvisorSession {
  return { version: ADVISOR_SESSION_VERSION, saveId, taskMessages: [], qaMessages: [], updatedAt: 0 };
}

export function normalizeAdvisorSession(saveId: string, value: unknown): AdvisorSession {
  const root = record(value);
  return {
    version: ADVISOR_SESSION_VERSION,
    saveId,
    taskMessages: normalizeMessages(root.taskMessages),
    qaMessages: normalizeMessages(root.qaMessages),
    updatedAt: bounded(root.updatedAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

export async function loadAdvisorProfile(): Promise<AdvisorProfile> {
  const stored = await dbGet<{ key: string; value: unknown }>('meta', PROFILE_KEY);
  return normalizeAdvisorProfile(stored?.value);
}

export async function saveAdvisorProfile(value: AdvisorProfile): Promise<AdvisorProfile> {
  const normalized = normalizeAdvisorProfile({ ...value, updatedAt: Date.now() });
  await dbPut('meta', { key: PROFILE_KEY, value: normalized });
  return normalized;
}

export async function loadAdvisorSession(saveId: string): Promise<AdvisorSession> {
  const stored = await dbGet<{ key: string; value: unknown }>('meta', SESSION_KEY(saveId));
  return normalizeAdvisorSession(saveId, stored?.value);
}

export async function saveAdvisorSession(value: AdvisorSession): Promise<AdvisorSession> {
  const normalized = normalizeAdvisorSession(value.saveId, { ...value, updatedAt: Date.now() });
  await dbPut('meta', { key: SESSION_KEY(value.saveId), value: normalized });
  return normalized;
}

export async function clearAdvisorSession(saveId: string): Promise<void> {
  await dbDelete('meta', SESSION_KEY(saveId));
}
