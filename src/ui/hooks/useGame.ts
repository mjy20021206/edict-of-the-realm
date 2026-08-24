// useGame.ts · 游戏回合 hook（React 粘合层）
// 把 runTurn 纯函数接到 React：管 state/history/流式/取消/存档
// 借鉴 chronicles-of-chaos GameScreen：useState 管 RuntimeState，无第三方状态库
//
// 分层（留余地，C6 §3/§11）：
//   runTurn = 纯逻辑（可测，不碰 React/浏览器）
//   useGame = React 粘合（副作用、异步、存档）
// 将来换 Node 后端代理：runTurn 不动，只换这里注入的 gateway

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameState } from '../../engine/state/schema';
import { createInitialState } from '../../engine/state/initialState';
import type { ApiConfig, LlmMessage, LlmTokenUsage, ModelGateway, TaskRoute } from '../../engine/llm/types';
import { runTurn } from '../../engine/turn/runTurn';
import { BrowserModelGateway } from '../../engine/llm/BrowserModelGateway';
import { resolveRoute, resolveConfig } from '../../engine/llm/taskRouter';
import type { TaskId } from '../../engine/llm/types';
import { dbGetAll, dbGet } from '../../storage/indexeddb';
import { loadGame, saveGame, writeTurnSnapshot, genId, type SaveSlot } from '../../storage/saveManager';
import { commitTurn, TurnWritebackRejectedError } from '../../storage/turnCommit';
import { createCommandId, type GameCommand } from '../../storage/commitKernel';
import { getScenario } from '../../content/scenarios';
import { buildOpeningNarrative } from '../../content/prompts';
import { compileMemoryContext, retrieveMemories, type MemoryConfig } from '../../engine/memory/memoryEngine';
import { compileLoreContext, selectLore } from '../../engine/lore/loreRuntime';
import { loadLoreProfile } from '../../storage/loreRepository';
import { embedRemote } from '../../engine/memory/embeddingClient';
import { listMemories, loadMemoryConfig, putMemory, retractMemoryFromCommittedRevision } from '../../storage/memoryRepository';
import { enqueueCommittedMemoryForRag } from '../../storage/memoryRagOutboxRepository';
import { flushMemoryRagOutbox } from '../../engine/memory/memoryRagSync';
import { loadPromptProfile } from '../../storage/promptRepository';
import { resolveDevAction, type DevActionId } from '../../engine/devActions';
import { resolveMilitaryAction, type MilitaryActionId } from '../../engine/militaryActions';
import { resolveEnginePeriod } from '../../engine/enginePeriodSettlement';
import { resolveArmyManagement, type ArmyManagementAction } from '../../engine/armyManagement';
import { resolveDiplomacyAction, type DiplomacyActionId } from '../../engine/diplomacyActions';
import { advanceMissionsForHook, resolveMissionAction, type MissionActionId } from '../../engine/missionActions';
import { createNewGameState, type CharacterSetup } from '../../engine/state/newGame';
import { commitDevAction } from '../../engine/workflows/commitDevAction';
import { commitMilitaryAction } from '../../engine/workflows/commitMilitaryAction';
import { commitArmyManagement } from '../../engine/workflows/commitArmyManagement';
import { commitDiplomacyAction } from '../../engine/workflows/commitDiplomacyAction';
import { commitMissionAction } from '../../engine/workflows/commitMissionAction';
import { commitEnginePeriod } from '../../engine/workflows/commitEnginePeriod';
import { toast } from '../components/toast';
import { persistTurnDerivatives } from '../../engine/turn/turnDerivatives';
import { reconcileCommand } from '../../storage/commandReconciliation';
import type { AgentProposal } from '../../engine/agent/agentContracts';
import { commitConfirmedAgentProposal, type AgentProposalCommitResult } from '../../engine/agent/commitConfirmedAgentProposal';

export type { CharacterSetup } from '../../engine/state/newGame';

// ===== C6 §11.2 玩家动作统一为 Command（留余地）=====
// MVP 实装 send-text + stop；将来加 choose-option/use-item/travel 不改接口
export type PlayerCommand =
  | { type: 'send-text'; text: string }
  | { type: 'system'; action: 'stop' | 'retry' };

// UI 显示用的消息（比 LlmMessage 多一个 streaming 标记）
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;   // true = 正在流式生成中
  error?: boolean;       // true = 本条生成失败
}

// 一回合的应用结果（UI 反馈用）
export interface TurnOutcome {
  applied: number;
  errors: string[];
  usage?: LlmTokenUsage;
  warnings?: string[];
}

interface MetaRecord {
  key: string;
  routes?: Partial<Record<TaskId, TaskRoute>>;
  useWriteback?: boolean;
}

export interface UseGameResult {
  state: GameState;
  messages: ChatMessage[];        // UI 显示（含流式中）
  isGenerating: boolean;
  error: string | null;
  outcome: TurnOutcome | null;    // 上回合结果
  blockingError: string | null;   // 提交结果不明时冻结写入，直到重新载入
  ready: boolean;                 // 配置与存档加载完
  currentSaveId: string | null;   // 已真正载入的存档，防止切档时闪旧状态
  currentRevision: number;        // 当前存档 revision；军师提案必须绑定它
  commitAgentProposal: (proposal: AgentProposal) => Promise<AgentProposalCommitResult>;
  noConfig: boolean;              // 没配任何 API 配置
  useWriteback: boolean;
  send: (text: string) => Promise<void>;
  dispatch: (cmd: PlayerCommand) => Promise<void>;
  applyDevAction: (actionId: DevActionId, cityName: string) => Promise<string>;
  applyMilitaryAction: (actionId: MilitaryActionId, armyName?: string) => Promise<string>;
  applyArmyManagement: (action: ArmyManagementAction) => Promise<string>;
  applyDiplomacyAction: (target: string, actionId: DiplomacyActionId) => Promise<string>;
  applyMissionAction: (taskId: string, action: MissionActionId) => Promise<string>;
  endTurn: () => Promise<void>;
  stop: () => void;
  undo: () => Promise<void>;
  canUndo: boolean;
  reset: () => Promise<void>;
  reloadConfig: () => Promise<void>;
  reloadCurrentSave: () => Promise<void>;
  startNewGame: (c: CharacterSetup) => Promise<string>;
}

// 不传 saveId 时新建一个内存周目（MVP：开局尚未走存档流程也能玩）
export function useGame(saveId?: string): UseGameResult {
  const [state, setState] = useState<GameState>(() => createInitialState());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<TurnOutcome | null>(null);
  const [blockingError, setBlockingError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [currentSaveId, setCurrentSaveId] = useState<string | null>(null);
  const [noConfig, setNoConfig] = useState(false);
  const [useWriteback, setUseWriteback] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  // 用 ref 存不触发渲染的"当前值"：history(LLM 用)、配置、存档、gateway、abort
  const historyRef = useRef<LlmMessage[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);     // 镜像 messages，供 undo 快照用
  const undoStackRef = useRef<Array<{ state: GameState; history: LlmMessage[]; messages: ChatMessage[]; memoryRevision?: number }>>([]);
  const configsRef = useRef<ApiConfig[]>([]);
  const routesRef = useRef<Partial<Record<TaskId, TaskRoute>>>({});
  const slotRef = useRef<SaveSlot | null>(null);
  const gwRef = useRef<ModelGateway | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mutationRef = useRef(false);       // IndexedDB 提交期间阻止第二个状态动作抢写
  const useWritebackRef = useRef(false);   // 镜像 state，避免 send 依赖 state 重建
  // 自定义开局（dynamic setup 协议）：冻结后待送入正常生成链的 canonical user 消息。
  const pendingOpeningRef = useRef<string | null>(null);

  if (!gwRef.current) gwRef.current = new BrowserModelGateway();

  // 初始化：加载存档（若有 saveId）+ 加载 API 配置/meta
  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setCurrentSaveId(null);
    slotRef.current = null;
    historyRef.current = [];
    messagesRef.current = [];
    undoStackRef.current = [];
    setMessages([]);
    setCanUndo(false);
    setOutcome(null);
    setError(null);
    setBlockingError(null);
    (async () => {
      try {
        // 存档
        if (saveId) {
          const slot = await loadGame(saveId);
          if (slot && !cancelled) {
            slotRef.current = slot;
            setState(slot.state);
            // 恢复对话历史；旧档无 history 时必须清空，不能串入上一周目。
            const loadedHistory = slot.history ?? [];
            historyRef.current = loadedHistory;
            setMessages(loadedHistory.filter((h) => h.role !== 'system').map((h) => ({ role: h.role as 'user' | 'assistant', content: h.content })));
            messagesRef.current = loadedHistory.filter((h) => h.role !== 'system').map((h) => ({ role: h.role as 'user' | 'assistant', content: h.content }));
            undoStackRef.current = [];
            setCanUndo(false);
            setOutcome(null);
            setError(null);
            setCurrentSaveId(slot.id);
          }
        }
        if (!slotRef.current && !cancelled) {
          // 新周目：建一个存档 slot（首次 saveGame 落盘）
          const slot: SaveSlot = {
            id: saveId ?? genId('save'),
            name: '184 黄巾起义',
            state: createInitialState(),
            createdAt: Date.now(),
            updatedAt: Date.now(),
            revision: 0,
          };
          const storedSlot = saveId ? await saveGame(slot, null) : slot;
          if (cancelled) return;
          slotRef.current = storedSlot;
          setState(slot.state);
          setCurrentSaveId(slot.id);
        }
        // API 配置
        const cfgs = await dbGetAll<ApiConfig>('apiConfigs');
        if (cancelled) return;
        configsRef.current = cfgs;
        setNoConfig(cfgs.length === 0);
        // meta（路由 + useWriteback）
        const meta = await dbGet<MetaRecord>('meta', 'settings');
        if (cancelled) return;
        if (meta?.routes) routesRef.current = meta.routes;
        if (meta?.useWriteback !== undefined) { setUseWriteback(meta.useWriteback); useWritebackRef.current = meta.useWriteback; }
      } catch (e) {
        console.error('[useGame] 初始化失败:', e);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => { cancelled = true; abortRef.current?.abort(); };
  }, [saveId]);

  // 镜像 messages 到 ref（undo 快照需要"回合前"的 messages）
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  // The Chroma copy is disposable derived data. Retry ready jobs after a
  // reload as well as after a fresh Save ACK; failures stay in the outbox.
  useEffect(() => {
    if (!ready) return;
    void flushMemoryRagOutbox().catch(() => undefined);
  }, [ready, currentSaveId]);

  // 取消生成
  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  // 回档/重 ROLL：弹出最近一次回合前的快照，恢复 state/history/messages
  const undo = useCallback(async () => {
    if (isGenerating || mutationRef.current || blockingError) return;
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const snap = stack.at(-1)!;
    const currentSlot = slotRef.current;
    mutationRef.current = true;
    try {
      if (currentSlot) {
        const nextSlot: SaveSlot = {
          ...currentSlot,
          state: snap.state,
          history: snap.history,
          revision: currentSlot.revision + 1,
        };
        slotRef.current = await saveGame(nextSlot, currentSlot.revision);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '回档保存失败。');
      return;
    } finally {
      mutationRef.current = false;
    }
    stack.pop();
    let cleanupWarning: string | null = null;
    if (currentSlot && snap.memoryRevision !== undefined) {
      try {
        await retractMemoryFromCommittedRevision(currentSlot.id, snap.memoryRevision);
        void flushMemoryRagOutbox().catch(() => undefined);
      } catch (cleanupError) {
        cleanupWarning = `回档已保存，但记忆派生清理待重试：${cleanupError instanceof Error ? cleanupError.message : '未知错误'}`;
      }
    }
    setState(snap.state);
    historyRef.current = snap.history;
    setMessages(snap.messages);
    messagesRef.current = snap.messages;
    setOutcome(null);
    setError(cleanupWarning);
    setCanUndo(stack.length > 0);
  }, [blockingError, isGenerating]);

  // 核心发送
  const send = useCallback(async (text: string) => {
    if (isGenerating || mutationRef.current || blockingError) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    const configs = configsRef.current;
    if (configs.length === 0) {
      setNoConfig(true);
      setError('未配置任何模型 API，请先到设置页添加。');
      return;
    }
    // 解析路由 + 配置（mainNarrative 任务）
    const route = resolveRoute('mainNarrative', routesRef.current);
    const config = resolveConfig(route, configs, configs[0]);
    mutationRef.current = true;

    // UI 立刻显示用户消息 + 占位 assistant
    setError(null);
    setOutcome(null);
    setIsGenerating(true);
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: trimmed },
      { role: 'assistant', content: '', streaming: true },
    ]);

    // 回合前数据（成功提交后再落快照，避免失败回合留下孤儿快照）
    const slot = slotRef.current;
    const turnCommand = slot ? {
      commandId: createCommandId('turn'),
      saveId: slot.id,
      baseRevision: slot.revision,
      type: 'narrative.turn',
      actor: 'player' as const,
      source: 'ui' as const,
      createdAt: Date.now(),
      payload: { playerInput: trimmed },
    } : undefined;
    const beforeState = state;

    // AbortController（用户点停止）
    const controller = new AbortController();
    abortRef.current = controller;

    // 传给 runTurn 的 history = 当前 historyRef（不含本次 user，runTurn 内部会加）
    const historyForLlm = historyRef.current;

    let settledNarrative = '';
    let candidateResult: Awaited<ReturnType<typeof runTurn>> | undefined;
    let memoryConfigForTurn: MemoryConfig | null = null;
    try {
      const memoryConfig = slot ? await loadMemoryConfig(slot.id) : null;
      memoryConfigForTurn = memoryConfig;
      const memoryRecords = slot && memoryConfig?.enabled ? await listMemories(slot.id) : [];
      let remoteQueryVector: number[] | undefined;
      if (memoryConfig?.vectorSearch && memoryRecords.some((record) => record.embeddingModel !== 'local-feature-v1')) {
        try {
          remoteQueryVector = (await embedRemote([trimmed], controller.signal)).vectors[0];
        } catch {
          // 服务不可用时保留关键词召回与旧版 local-feature-v1 向量召回。
        }
      }
      const memoryHits = memoryConfig ? retrieveMemories(memoryRecords, trimmed, memoryConfig, remoteQueryVector) : [];
      const memoryContext = memoryConfig ? compileMemoryContext(memoryHits, memoryConfig.maxContextChars) : '';
      const loreProfile = await loadLoreProfile();
      const loreSelection = loreProfile.enabled
        ? selectLore({ entries: loreProfile.entries, history: historyForLlm, playerInput: trimmed, maxChars: loreProfile.maxContextChars, contentMode: loreProfile.contentMode, target: 'narrative', scenarioId: state.基础信息.剧本ID })
        : { context: '', selectedIds: [], usedChars: 0, trace: [] };
      const promptProfile = slot ? await loadPromptProfile(slot.id) : undefined; // 未定制时传 undefined，让 compileMessages 按身份动态装配
      const mode: 'A' | 'B' = useWritebackRef.current ? 'B' : 'A';
      const writebackRoute = mode === 'B' ? resolveRoute('stateWriteback', routesRef.current) : undefined;
      const result = await runTurn({
        state,
        history: historyForLlm,
        playerInput: trimmed,
        gateway: gwRef.current!,
        config,
        route,
        mode,
        writebackRoute,
        signal: controller.signal,
        timeoutMs: 120_000,
        memoryContext,
        loreContext: compileLoreContext(loreSelection),
        loreTrace: loreSelection.trace,
        promptProfile: promptProfile?.customized ? promptProfile : undefined,
        onDelta: (delta) => {
          // 流式：更新最后一条 assistant 的 content（累加）
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last && last.role === 'assistant') {
              next[next.length - 1] = { ...last, content: last.content + delta };
            }
            return next;
          });
        },
      });

      settledNarrative = result.narrative;
      candidateResult = result;
      const committed = await commitTurn({
        slot,
        beforeHistory: historyForLlm,
        playerInput: trimmed,
        result,
        command: turnCommand,
      });

      // IndexedDB 已成功，才提交 React state、history、slot 与 undo。
      setState(committed.state);
      historyRef.current = committed.history;
      slotRef.current = committed.slot;
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === 'assistant') {
          next[next.length - 1] = { ...last, content: result.narrative, streaming: false };
        }
        return next;
      });
      // 入 undo 栈（保存"本回合前"的 state/history/messages，供回档）
      undoStackRef.current.push({
        state,                                  // beforeState（闭包，send 依赖 state 故最新）
        history: historyForLlm,                 // 回合前的 LLM history
        messages: messagesRef.current,          // 回合前的 UI messages
        memoryRevision: committed.commit?.fact.resultRevision,
      });
      setCanUndo(true);

      const derivativeResult = await persistTurnDerivatives({
        slot: committed.slot,
        result,
        playerInput: trimmed,
        beforeState,
        memoryConfig,
        commitRevision: committed.commit?.fact.resultRevision,
        commitFactId: committed.commit?.fact.factId,
        signal: controller.signal,
      }, {
        embed: (texts, signal) => embedRemote(texts, signal),
        putMemory,
        enqueueMemoryRag: async (record) => {
          await enqueueCommittedMemoryForRag(record);
          void flushMemoryRagOutbox().catch(() => undefined);
        },
        writeSnapshot: writeTurnSnapshot,
      });
      setOutcome({
        applied: result.applied,
        errors: result.errors,
        usage: result.usage,
        warnings: derivativeResult.warnings.length > 0 ? derivativeResult.warnings : undefined,
      });
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === 'AbortError';
      const rejected = e instanceof TurnWritebackRejectedError;
      let recoveredAfterAckLoss = false;
      let reconciliationBlockedMessage = '';
      if (!aborted && !rejected && candidateResult && turnCommand) {
        try {
          const reconciliation = await reconcileCommand(turnCommand);
          if (reconciliation.status === 'committed') {
            const recoveredSlot = reconciliation.slot;
            const recoveredHistory = recoveredSlot.history ?? [
              ...historyForLlm,
              { role: 'user' as const, content: trimmed },
              candidateResult.assistantMessage,
            ];
            setState(recoveredSlot.state);
            historyRef.current = recoveredHistory;
            slotRef.current = recoveredSlot;
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.role === 'assistant') next[next.length - 1] = { ...last, content: candidateResult!.narrative, streaming: false };
              return next;
            });
            undoStackRef.current.push({ state: beforeState, history: historyForLlm, messages: messagesRef.current, memoryRevision: reconciliation.fact.resultRevision });
            setCanUndo(true);
            const derivativeResult = await persistTurnDerivatives({
              slot: recoveredSlot,
              result: candidateResult,
              playerInput: trimmed,
              beforeState,
              memoryConfig: memoryConfigForTurn,
              commitRevision: reconciliation.fact.resultRevision,
              commitFactId: reconciliation.fact.factId,
              signal: controller.signal,
            }, {
              embed: (texts, signal) => embedRemote(texts, signal),
              putMemory,
              enqueueMemoryRag: async (record) => {
                await enqueueCommittedMemoryForRag(record);
                void flushMemoryRagOutbox().catch(() => undefined);
              },
              writeSnapshot: writeTurnSnapshot,
            });
            setOutcome({
              applied: candidateResult.applied,
              errors: candidateResult.errors,
              usage: candidateResult.usage,
              warnings: ['提交确认响应丢失，已按原 commandId 从存档恢复。', ...derivativeResult.warnings],
            });
            setError(null);
            recoveredAfterAckLoss = true;
          } else if (reconciliation.status === 'blocked') {
            reconciliationBlockedMessage = `提交状态无法确认：${reconciliation.reason} 请重新载入当前周目。`;
          }
        } catch (reconcileError) {
          reconciliationBlockedMessage = `提交状态无法确认：${reconcileError instanceof Error ? reconcileError.message : '对账失败'} 请重新载入当前周目。`;
        }
      }
      if (recoveredAfterAckLoss) return;
      const msg = aborted
        ? '已停止生成。'
        : rejected
          ? e.message
        : e instanceof Error ? e.message : '生成失败。';
      if (reconciliationBlockedMessage) {
        setBlockingError(reconciliationBlockedMessage);
        setError(reconciliationBlockedMessage);
      } else {
        setError(msg);
      }
      if (rejected) setOutcome({ applied: 0, errors: e.errors, usage: e.usage });
      // 失败/取消：把占位 assistant 标记为 error（保留已生成的部分文本）
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === 'assistant') {
          next[next.length - 1] = {
            ...last,
            streaming: false,
            error: true,
            content: (rejected ? e.narrative : settledNarrative) || last.content || (aborted ? '（已取消）' : '（生成失败）'),
          };
        }
        return next;
      });
      // user 消息保留（允许重试），history 不 push
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
      mutationRef.current = false;
    }
  }, [blockingError, isGenerating, state]);

  // 自定义开局（dynamic setup）：冻结后把玩家的 canonical user 消息送入正常生成链，
  // 世界书检索、状态投影与变量回写全部走既有回合协议；失败时沿用 send 的错误恢复语义。
  useEffect(() => {
    const pending = pendingOpeningRef.current;
    if (!pending || !ready || !currentSaveId) return;
    if (historyRef.current.length > 0 || messagesRef.current.length > 0) return;
    pendingOpeningRef.current = null;
    void send(pending);
  }, [ready, currentSaveId, state, send]);

  // 地图内政动作（本地脚本结算，不走 LLM；阶段D-2 铁计算）
  const applyDevAction = useCallback(async (actionId: DevActionId, cityName: string): Promise<string> => {
    if (blockingError) return '存档提交状态待确认，请先重新载入当前周目。';
    if (isGenerating || mutationRef.current) return '状态提交中，请稍候。';
    const currentSlot = slotRef.current;
    if (currentSlot) {
      const command: GameCommand = {
        commandId: createCommandId('dev'),
        saveId: currentSlot.id,
        baseRevision: currentSlot.revision,
        type: `development.${actionId}`,
        actor: 'player',
        source: 'ui',
        createdAt: Date.now(),
        payload: { actionId, cityName },
      };
      mutationRef.current = true;
      try {
        const committed = await commitDevAction(command, currentSlot, actionId, cityName);
        if (!committed.ok) return committed.summary;
        undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
        setCanUndo(true);
        slotRef.current = committed.slot;
        setState(committed.state);
        setError(null);
        return committed.summary;
      } catch (saveError) {
        const message = saveError instanceof Error ? saveError.message : '内政存档失败。';
        setError(message);
        return `军令未提交：${message}`;
      } finally {
        mutationRef.current = false;
      }
    }

    const r = resolveDevAction(state, actionId, cityName);
    if (r.applied === 0) return r.summary;
    // 记入事件日志（可回顾）
    const eventPrefix = `${r.newState.基础信息.年份}${r.newState.基础信息.月份}${actionId}`;
    let eventSequence = Object.keys(r.newState.事件).length + 1;
    while (`${eventPrefix}${eventSequence}` in r.newState.事件) eventSequence += 1;
    r.newState.事件[`${eventPrefix}${eventSequence}`] = {
      时间: `${r.newState.基础信息.年份}年${r.newState.基础信息.月份}月`,
      地点: cityName, 类型: '内政', 参与者: state.主角.姓名,
      摘要: r.summary, 影响: '', 后续钩子: '', 重要度: '常',
      更新时间: new Date().toISOString(),
    };
    const missionProgress = advanceMissionsForHook(r.newState, `dev:${actionId}`);
    const nextState = missionProgress.ok ? missionProgress.newState : r.newState;
    const summary = [r.summary, ...missionProgress.summaries].join('；');
    // 无存档的临时试玩只更新内存，不触发持久化。
    undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
    setCanUndo(true);
    setState(nextState);
    setError(null);
    return summary;
  }, [blockingError, isGenerating, state]);

  // 军师提案的唯一正式写入口：仍复用领域 workflow，不接受模型直接传入新状态。
  const commitAgentProposal = useCallback(async (proposal: AgentProposal): Promise<AgentProposalCommitResult> => {
    const currentSlot = slotRef.current;
    if (!currentSlot) return { ok: false, status: 'rejected', summary: '当前周目尚未建立可写入的存档。' };
    if (blockingError) return { ok: false, status: 'persistence-error', summary: '存档提交状态待确认，请先重新载入当前周目。', slot: currentSlot };
    if (isGenerating || mutationRef.current) return { ok: false, status: 'rejected', summary: '状态提交中，请稍候。', slot: currentSlot };
    mutationRef.current = true;
    try {
      const result = await commitConfirmedAgentProposal(proposal, currentSlot);
      if (result.ok) {
        if (result.status === 'committed') {
          undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
          setCanUndo(true);
        }
        slotRef.current = result.slot;
        setState(result.slot.state);
        setError(null);
      }
      return result;
    } catch (error) {
      const summary = error instanceof Error ? error.message : '军师军令提交失败。';
      setError(summary);
      return { ok: false, status: 'persistence-error', summary, slot: currentSlot };
    } finally {
      mutationRef.current = false;
    }
  }, [blockingError, isGenerating, state]);

  // 军务动作（本地战备公式；动作、任务推进、事件和存档共用一个 revision）
  const applyMilitaryAction = useCallback(async (actionId: MilitaryActionId, armyName = '本部'): Promise<string> => {
    if (blockingError) return '存档提交状态待确认，请先重新载入当前周目。';
    if (isGenerating || mutationRef.current) return '状态提交中，请稍候。';
    const currentSlot = slotRef.current;
    if (currentSlot) {
      const command: GameCommand = {
        commandId: createCommandId('military'), saveId: currentSlot.id, baseRevision: currentSlot.revision,
        type: `military.${actionId}`, actor: 'player', source: 'ui', createdAt: Date.now(),
        payload: { actionId, armyName },
      };
      mutationRef.current = true;
      try {
        const committed = await commitMilitaryAction(command, currentSlot, actionId, armyName);
        if (!committed.ok) return committed.summary;
        undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
        setCanUndo(true);
        slotRef.current = committed.slot;
        setState(committed.state);
        setError(null);
        return committed.summary;
      } catch (saveError) {
        const message = saveError instanceof Error ? saveError.message : '军务存档失败。';
        setError(message);
        return `军务未提交：${message}`;
      } finally {
        mutationRef.current = false;
      }
    }

    const result = resolveMilitaryAction(state, actionId, armyName);
    if (!result.ok) return result.summary;

    const eventPrefix = `${result.newState.基础信息.年份}${result.newState.基础信息.月份}military${actionId}`;
    let eventSequence = Object.keys(result.newState.事件).length + 1;
    while (`${eventPrefix}${eventSequence}` in result.newState.事件) eventSequence += 1;
    result.newState.事件[`${eventPrefix}${eventSequence}`] = {
      时间: `${result.newState.基础信息.年份}年${result.newState.基础信息.月份}月`,
      地点: result.newState.军事.兵马[armyName]?.驻地 || result.newState.主角.所在地域,
      类型: '军务', 参与者: state.主角.姓名,
      摘要: result.summary, 影响: `${armyName}战备变化`, 后续钩子: '', 重要度: '常',
      更新时间: new Date().toISOString(),
    };
    const missionProgress = advanceMissionsForHook(result.newState, result.hook);
    const nextState = missionProgress.ok ? missionProgress.newState : result.newState;
    const summary = [result.summary, ...missionProgress.summaries].join('；');

    undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
    setCanUndo(true);
    setState(nextState);
    setError(null);
    return summary;
  }, [blockingError, isGenerating, state]);

  const applyArmyManagement = useCallback(async (action: ArmyManagementAction): Promise<string> => {
    if (blockingError) return '存档提交状态待确认，请先重新载入当前周目。';
    if (isGenerating || mutationRef.current) return '状态提交中，请稍候。';
    const currentSlot = slotRef.current;
    if (currentSlot) {
      const command: GameCommand = { commandId: createCommandId('army'), saveId: currentSlot.id, baseRevision: currentSlot.revision, type: `army.${action.type}`, actor: 'player', source: 'ui', createdAt: Date.now(), payload: action };
      mutationRef.current = true;
      try {
        const committed = await commitArmyManagement(command, currentSlot, action);
        if (!committed.ok) return committed.summary;
        undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current }); setCanUndo(true);
        slotRef.current = committed.slot; setState(committed.state); setError(null); return committed.summary;
      } catch (error) {
        const message = error instanceof Error ? error.message : '部队编制存档失败。'; setError(message); return `部队编制未提交：${message}`;
      } finally { mutationRef.current = false; }
    }
    const result = resolveArmyManagement(state, action);
    if (!result.ok) return result.summary;
    const eventPrefix = `${result.newState.基础信息.年份}${result.newState.基础信息.月份}${result.hook}`;
    let eventSequence = Object.keys(result.newState.事件).length + 1;
    while (`${eventPrefix}${eventSequence}` in result.newState.事件) eventSequence += 1;
    result.newState.事件[`${eventPrefix}${eventSequence}`] = {
      时间: `${result.newState.基础信息.年份}年${result.newState.基础信息.月份}月`,
      地点: result.newState.主角.所在地域, 类型: '军务', 参与者: state.主角.姓名,
      摘要: result.summary, 影响: '部队编制变化', 后续钩子: '', 重要度: '常', 更新时间: new Date().toISOString(),
    };
    const missionProgress = advanceMissionsForHook(result.newState, result.hook);
    const nextState = missionProgress.ok ? missionProgress.newState : result.newState;
    const summary = [result.summary, ...missionProgress.summaries].join('；');
    undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
    setCanUndo(true);
    setState(nextState);
    setError(null);
    return summary;
  }, [blockingError, isGenerating, state]);

  const applyDiplomacyAction = useCallback(async (target: string, actionId: DiplomacyActionId): Promise<string> => {
    if (blockingError) return '存档提交状态待确认，请先重新载入当前周目。';
    if (isGenerating || mutationRef.current) return '状态提交中，请稍候。';
    const currentSlot = slotRef.current;
    if (currentSlot) {
      const command: GameCommand = { commandId: createCommandId('diplomacy'), saveId: currentSlot.id, baseRevision: currentSlot.revision, type: `diplomacy.${actionId}`, actor: 'player', source: 'ui', createdAt: Date.now(), payload: { target, actionId } };
      mutationRef.current = true;
      try {
        const committed = await commitDiplomacyAction(command, currentSlot, target, actionId);
        if (!committed.ok) return committed.summary;
        undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current }); setCanUndo(true);
        slotRef.current = committed.slot; setState(committed.state); setError(null); return committed.summary;
      } catch (error) {
        const message = error instanceof Error ? error.message : '外交存档失败。'; setError(message); return `外交未提交：${message}`;
      } finally { mutationRef.current = false; }
    }
    const result = resolveDiplomacyAction(state, target, actionId);
    if (!result.ok) return result.summary;
    const eventId = `${result.newState.基础信息.年份}${result.newState.基础信息.月份}${result.hook}${Object.keys(result.newState.事件).length + 1}`;
    result.newState.事件[eventId] = { 时间: `${result.newState.基础信息.年份}年${result.newState.基础信息.月份}月`, 地点: result.newState.主角.所在地域, 类型: '外交', 参与者: `${state.主角.姓名}、${target}`, 摘要: result.summary, 影响: `对${target}关系变化`, 后续钩子: '', 重要度: actionId === 'alliance' || actionId === 'breakAlliance' ? '重要' : '常', 更新时间: new Date().toISOString() };
    undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current }); setCanUndo(true); setState(result.newState); setError(null); return result.summary;
  }, [blockingError, isGenerating, state]);

  // 任务状态机（本地规则结算；LLM 只能写公开叙事字段，不能发放数值奖励）
  const applyMissionAction = useCallback(async (taskId: string, action: MissionActionId): Promise<string> => {
    if (blockingError) return '存档提交状态待确认，请先重新载入当前周目。';
    if (isGenerating || mutationRef.current) return '状态提交中，请稍候。';
    const currentSlot = slotRef.current;
    if (currentSlot) {
      const command: GameCommand = { commandId: createCommandId('mission'), saveId: currentSlot.id, baseRevision: currentSlot.revision, type: `mission.${action}`, actor: 'player', source: 'ui', createdAt: Date.now(), payload: { taskId, action } };
      mutationRef.current = true;
      try {
        const committed = await commitMissionAction(command, currentSlot, taskId, action);
        if (!committed.ok) return committed.summary;
        undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current }); setCanUndo(true);
        slotRef.current = committed.slot; setState(committed.state); setError(null); return committed.summary;
      } catch (error) {
        const message = error instanceof Error ? error.message : '任务存档失败。'; setError(message); return `任务未提交：${message}`;
      } finally { mutationRef.current = false; }
    }
    const result = resolveMissionAction(state, taskId, action);
    if (!result.ok) return result.summary;


    undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
    setCanUndo(true);
    setState(result.newState);
    setError(null);
    return result.summary;
  }, [blockingError, isGenerating, state]);

  // 结束本旬：推进时令；跨月时才进行钱粮与任务期限结算
  const endTurn = useCallback(async () => {
    if (blockingError || isGenerating || mutationRef.current) return;
    const currentSlot = slotRef.current;
    if (currentSlot) {
      const command: GameCommand = { commandId: createCommandId('period'), saveId: currentSlot.id, baseRevision: currentSlot.revision, type: 'calendar.end-period', actor: 'player', source: 'ui', createdAt: Date.now(), payload: { year: state.基础信息.年份, month: state.基础信息.月份, period: state.基础信息.日期 <= 10 ? '上旬' : state.基础信息.日期 <= 20 ? '中旬' : '下旬' } };
      mutationRef.current = true;
      try {
        const committed = await commitEnginePeriod(command, currentSlot);
        undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current }); setCanUndo(true);
        slotRef.current = committed.slot; setState(committed.state); setError(null);
        toast.show(committed.summary, committed.commit.fact.importance === '重要' ? 'error' : 'success');
        return;
      } catch (error) {
        setError(error instanceof Error ? error.message : '旬结存档失败。'); return;
      } finally { mutationRef.current = false; }
    }
    const settled = resolveEnginePeriod(state);
    const nextDraft = settled.newState;
    undoStackRef.current.push({ state, history: historyRef.current, messages: messagesRef.current });
    setCanUndo(true);
    setState(nextDraft);
    setError(null);
    toast.show(settled.log.summary, settled.log.monthlySettlement?.粮秣不足 ? 'error' : 'success');
  }, [blockingError, isGenerating, state]);

  // C6 §11.2 统一动作入口（留余地：将来加动作不改 UI 调用方）
  const dispatch = useCallback(async (cmd: PlayerCommand) => {
    switch (cmd.type) {
      case 'send-text':
        return send(cmd.text);
      case 'system':
        if (cmd.action === 'stop') stop();
        // retry 留待 Day5（需重发上一条 user）
        break;
    }
  }, [send, stop]);

  const reloadConfig = useCallback(async () => {
    try {
      const cfgs = await dbGetAll<ApiConfig>('apiConfigs');
      configsRef.current = cfgs;
      setNoConfig(cfgs.length === 0);
      const meta = await dbGet<MetaRecord>('meta', 'settings');
      if (meta?.routes) routesRef.current = meta.routes;
      if (meta?.useWriteback !== undefined) { setUseWriteback(meta.useWriteback); useWritebackRef.current = meta.useWriteback; }
    } catch (e) {
      console.error('[useGame] reloadConfig 失败:', e);
    }
  }, []);

  const reloadCurrentSave = useCallback(async () => {
    if (isGenerating || mutationRef.current) return;
    const id = slotRef.current?.id;
    if (!id) return;
    try {
      const loaded = await loadGame(id);
      if (!loaded) throw new Error('当前周目不存在。');
      slotRef.current = loaded;
      setState(loaded.state);
      const loadedHistory = loaded.history ?? [];
      historyRef.current = loadedHistory;
      const loadedMessages = loadedHistory
        .filter((message) => message.role !== 'system')
        .map((message) => ({ role: message.role as 'user' | 'assistant', content: message.content }));
      setMessages(loadedMessages);
      messagesRef.current = loadedMessages;
      undoStackRef.current = [];
      setCanUndo(false);
      setOutcome(null);
      setError(null);
      setBlockingError(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : '重新载入当前周目失败。');
    }
  }, [isGenerating]);

  const reset = useCallback(async () => {
    if (blockingError || mutationRef.current) return;
    stop();
    const fresh = createInitialState();
    mutationRef.current = true;
    try {
      const currentSlot = slotRef.current;
      if (currentSlot) {
        const nextSlot: SaveSlot = { ...currentSlot, state: fresh, history: [], revision: currentSlot.revision + 1 };
        slotRef.current = await saveGame(nextSlot, currentSlot.revision);
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '重置存档失败。');
      return;
    } finally {
      mutationRef.current = false;
    }
    setState(fresh);
    historyRef.current = [];
    undoStackRef.current = [];
    setCanUndo(false);
    setMessages([]);
    setError(null);
    setOutcome(null);
    setBlockingError(null);
  }, [blockingError, stop]);

  // 开局创角：用 CharacterSetup 初始化 state.主角 + 武将能力，落档
  // 开场策略（tavern-card-builder opening-strategies）：
  //   君主/武将线 = fixed greeting：确定性初始化 + 模板开场（第一条 assistant 消息）；
  //   自定义线 = dynamic setup：玩家开场正文是唯一 canonical user 消息，
  //     有可用模型时不在此伪造开场，由 pendingOpening 延迟送入正常生成链
  //     （世界书/状态投影/变量回写全生效）；无模型时降级为模板开场（离线可玩）。
  const startNewGame = useCallback(async (c: CharacterSetup): Promise<string> => {
    if (mutationRef.current) throw new Error('状态提交中，请稍候。');
    mutationRef.current = true;
    stop();
    const fresh = createNewGameState(c);
    const scn = getScenario(c.剧本ID);
    const openingText = c.开场正文?.trim() ?? '';
    const dynamicOpening = openingText !== '' && configsRef.current.length > 0;
    const opening = buildOpeningNarrative(fresh);
    const openingMsg: LlmMessage = { role: 'assistant', content: opening };
    const openingHistory: LlmMessage[] = openingText === ''
      ? [openingMsg]
      : (dynamicOpening ? [] : [{ role: 'user', content: openingText }, openingMsg]);
    // 创建全新 slot（不复用旧的，避免覆盖已读存档；返回新 id 供 App 同步 saveId）
    const newSlot: SaveSlot = {
      id: genId('save'),
      name: `${c.姓名} · ${scn?.名称 ?? c.剧本ID}`,
      state: fresh,
      history: openingHistory,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      revision: 0,
    };
    try {
      const stored = await saveGame(newSlot, null);
      slotRef.current = stored;
      setCurrentSaveId(stored.id);
      undoStackRef.current = [];
      setCanUndo(false);
      setState(fresh);
      historyRef.current = openingHistory;
      setMessages(openingHistory
        .filter((message): message is LlmMessage & { role: 'user' | 'assistant' } => message.role !== 'system')
        .map((message) => ({ role: message.role, content: message.content })));
      pendingOpeningRef.current = dynamicOpening ? openingText : null;
      setOutcome(null);
      setError(null);
      setBlockingError(null);
      return stored.id;
    } finally {
      mutationRef.current = false;
    }
  }, [stop]);

  return {
    state, messages, isGenerating, error, outcome, blockingError,
    ready, currentSaveId, currentRevision: slotRef.current?.revision ?? 0, noConfig, useWriteback, canUndo,
    send, dispatch, stop, undo, reset, reloadConfig, reloadCurrentSave, startNewGame, applyDevAction, applyMilitaryAction, commitAgentProposal, applyArmyManagement, applyDiplomacyAction, applyMissionAction, endTurn,
  };
}
