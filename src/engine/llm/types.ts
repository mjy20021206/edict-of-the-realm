// types.ts · 模型网关类型契约
// 这里定义所有"形状"：消息/配置/请求/响应/网关接口/任务路由
// 为什么单独抽 types.ts：契约与实现分离。gateway/adapter/router 都依赖这套类型，
// 改实现不改契约，换 provider 不改上层。这是 TypeScript "接口先行"的工程习惯。

// ===== 消息 =====
// LLM 对话就是 messages 数组，每条 {role, content}
// role 三种：system(系统指令/人设) / user(玩家或调用方) / assistant(AI 回复)
export type LlmMessageRole = 'system' | 'user' | 'assistant';

export interface LlmMessage {
  role: LlmMessageRole;
  content: string;
  // prefix=true 表示"接续上次 assistant 输出"（DeepSeek/GLM 的 prefix 模式），MVP 暂不用
  prefix?: boolean;
}

// ===== Provider（模型供应商）=====
// 不同厂商 API 协议不同，分两大组（比喻）：
//   普通话组(OpenAI-compatible)：OpenAI/DeepSeek/GLM/MiMo/自定义，都用 /chat/completions + Bearer
//   方言组(Anthropic)：Claude，用 /messages + x-api-key + system 单独字段
// Day2 先验 DeepSeek(普通话主路径)，Day6 补 Claude(方言)
export type ApiProviderId = 'openai' | 'deepseek' | 'anthropic' | 'claude' | 'mimo' | 'custom';

// ===== 模型配置（存 IndexedDB apiConfigs store）=====
// 用户在设置页填一张表 = 一个 ApiConfig。可配多套，任务路由分配。
// 安全：apiKey 只存本地 IndexedDB，不上传任何服务端
export interface ApiConfig {
  id: string;            // 唯一标识，如 'cfg-ab12cd'
  name: string;          // 显示名，如 'DeepSeek 主叙述'
  provider: ApiProviderId;
  baseUrl: string;       // 如 'https://api.deepseek.com/v1'
  apiKey: string;        // 密钥，只存本地
  model: string;         // 如 'deepseek-chat'
  temperature?: number;  // 采样温度，越低越确定
  maxOutputTokens?: number;
  stream?: boolean;
  webSearch?: boolean;
  contextSize?: number;
  topP?: number;
}

// ===== 任务路由（9路，学 chronicles ApiTaskId）=====
// 不同任务用不同模型/温度：主叙述要创意(温度0.8流式)，状态解析要确定(温度0不流式)
// 比喻：剧团不同角色找不同演员。路由表 = 排班表。
export type TaskId =
  | 'mainNarrative'    // 主叙述（流式，温度0.8）
  | 'stateWriteback'   // 额外模型解析（不流式，温度0）
  | 'quickInteraction' // 快速交互（短回复）
  | 'opening'          // 开局生成
  | 'characterCreator' // 创角判定
  | 'combatResolve'    // 战斗结算
  | 'loreSummary'      // Lore 摘要
  | 'embellish'        // 润色
  | 'summarize';       // 历史压缩

export interface TaskRoute {
  configId: string;        // 指向哪个 ApiConfig，'default' 表示用第一个配置
  temperature?: number;    // 覆盖配置温度
  maxOutputTokens?: number;
  stream?: boolean;        // 是否流式
}

// ===== 请求/响应 =====
export interface GenerateRequest {
  config: ApiConfig;
  messages: LlmMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  responseFormat?: 'json_object' | 'text';
  onContentDelta?: (delta: string) => void; // 流式回调，每来一段文本调一次
  signal?: AbortSignal;                      // 取消信号（用户点停止/超时）
  timeoutMs?: number;
}

export interface LlmTokenUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface GenerateResult {
  content: string;
  provider: ApiProviderId;
  model: string;
  usage?: LlmTokenUsage;
  raw?: unknown;
}

// ===== 网关接口 =====
// 接口 = 契约。BrowserModelGateway 实现它；将来换 Node 后端代理也实现它，上层不感知。
// 这就是"面向接口编程"：上层只认 ModelGateway，不关心是浏览器直连还是后端代理。
export interface ModelGateway {
  generate(request: GenerateRequest): Promise<GenerateResult>;
}

// 空内容异常（LLM 返回空字符串时抛，上层据此重试或降级）
// 注：TS6 的 erasableSyntaxOnly 禁止 constructor 参数属性，所以 usage 显式声明为字段
export class LlmEmptyContentError extends Error {
  readonly usage?: LlmTokenUsage;
  constructor(message: string, usage?: LlmTokenUsage) {
    super(message);
    this.name = 'LlmEmptyContentError';
    this.usage = usage;
  }
}
