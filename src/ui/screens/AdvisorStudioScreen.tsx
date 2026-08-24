import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, CheckCircle2, ChevronDown, ClipboardCheck, Clock3, FileQuestion, ImagePlus, LoaderCircle, RefreshCw, Search, ShieldCheck, Sparkles, Square, Swords, Trash2, X } from 'lucide-react';
import { ServerAgentModelGateway, SERVER_AGENT_CONFIG, type AgentVisionGatewayHealth } from '@/engine/llm/ServerAgentModelGateway';
import { runAdvisorAgent, type AdvisorResult } from '@/engine/agent/advisorAgent';
import { checkAgentProposal } from '@/engine/agent/agentProposal';
import { createDegradedImageObservation, type AgentObservation } from '@/engine/agent/agentObservation';
import { createObservationQuestionDraft } from '@/engine/agent/observationQuestionDraft';
import type { AgentAttachment, AgentProposal } from '@/engine/agent/agentContracts';
import type { AgentProposalCommitResult } from '@/engine/agent/commitConfirmedAgentProposal';
import type { RecentCommandReceipt } from '@/storage/commandHistory';
import { listMemories, loadMemoryConfig } from '@/storage/memoryRepository';
import { loadLoreProfile } from '@/storage/loreRepository';
import { resolveRemoteQueryEmbedding } from '@/engine/memory/embeddingClient';
import { browserKnowledgeRag } from '@/engine/agent/knowledgeRagClient';
import type { GameState } from '@/engine/state/schema';
import { StudioShell } from './PromptStudioScreen';

const suggestions = ['洛阳现在的归属与经营情况如何？', '此前有哪些重要盟约或事件？', '当前最需要优先处理哪项军务？'];

function visionCapabilityLabel(health: AgentVisionGatewayHealth | undefined): string {
  if (health?.status === 'ready') return '已声明，尚未启用请求';
  if (health?.status === 'protocol-not-declared') return '未声明图片请求协议';
  if (health?.status === 'capability-not-declared') return '未声明图片能力';
  return '未配置';
}

export default function AdvisorStudioScreen({ saveId, state, revision, recentReceipt, onCommitProposal, onBack }: { saveId: string; state: GameState; revision: number; recentReceipt?: RecentCommandReceipt; onCommitProposal: (proposal: AgentProposal) => Promise<AgentProposalCommitResult>; onBack: () => void }) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<AdvisorResult>();
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('军师待命');
  const [expanded, setExpanded] = useState<string>();
  const [proposal, setProposal] = useState<AgentProposal>();
  const [submittingProposal, setSubmittingProposal] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [attachment, setAttachment] = useState<AgentAttachment>();
  const [observation, setObservation] = useState<AgentObservation>();
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [attachmentError, setAttachmentError] = useState('');
  const gateway = useMemo(() => new ServerAgentModelGateway(), []);
  const [visionHealth, setVisionHealth] = useState<AgentVisionGatewayHealth>();
  const askControllerRef = useRef<AbortController | undefined>(undefined);

  useEffect(() => { void ServerAgentModelGateway.visionHealth().then(setVisionHealth).catch(() => setVisionHealth(undefined)); }, []);
  useEffect(() => () => askControllerRef.current?.abort(), []);
  useEffect(() => {
    if (!proposal || proposal.status === 'rejected') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [proposal]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const proposalCheck = proposal ? checkAgentProposal(proposal, revision, now) : undefined;
  const observationDraft = observation ? createObservationQuestionDraft(observation) : undefined;
  const remainingSeconds = proposal ? Math.max(0, Math.ceil((proposal.expiresAt - now) / 1_000)) : 0;

  const ask = async (value = query, preserveResult = false) => {
    const trimmed = value.trim();
    if (!trimmed || askControllerRef.current) return;
    const controller = new AbortController();
    askControllerRef.current = controller;
    setQuery(trimmed); setLoading(true); setStatus('军师正在规划检索路径');
    if (!preserveResult) { setResult(undefined); setProposal(undefined); }
    try {
      const [memories, memoryConfig, loreProfile, health] = await Promise.all([
        listMemories(saveId),
        loadMemoryConfig(saveId),
        loadLoreProfile(),
        ServerAgentModelGateway.health().catch(() => ({ configured: false })),
      ]);
      if (controller.signal.aborted) throw new DOMException('Advisor request cancelled', 'AbortError');
      const remoteEmbedding = await resolveRemoteQueryEmbedding({ query: trimmed, vectorSearchEnabled: memoryConfig.vectorSearch, embeddingModels: memories.map((memory) => memory.embeddingModel), signal: controller.signal });
      const advisor = await runAdvisorAgent({
        query: trimmed, saveId, state, revision, memories, memoryConfig, loreProfile,
        remoteQueryVector: remoteEmbedding.vector, gateway: health.configured ? gateway : undefined, config: health.configured ? SERVER_AGENT_CONFIG : undefined, knowledgeRag: browserKnowledgeRag, signal: controller.signal,
      });
      if (controller.signal.aborted || askControllerRef.current !== controller) return;
      setResult(advisor); setProposal(advisor.proposal); setNow(Date.now()); setStatus(advisor.mode === 'llm' ? `已完成 · ${advisor.model ?? '服务端模型'}` : '已完成 · 本地只读摘要');
      setExpanded(advisor.evidence[0]?.tool);
    } catch (error) {
      if (askControllerRef.current === controller) setStatus(controller.signal.aborted ? '已取消本次问策。' : error instanceof Error ? error.message : '军师暂时无法回答');
    } finally {
      if (askControllerRef.current === controller) {
        askControllerRef.current = undefined;
        setLoading(false);
      }
    }
  };

  const cancelAsk = () => {
    const controller = askControllerRef.current;
    if (!controller) return;
    controller.abort();
    setStatus('正在取消本次问策…');
  };

  const confirmProposal = async () => {
    if (!proposal || !proposalCheck?.valid || submittingProposal) return;
    setProposal((current) => current ? { ...current, status: 'confirmed' } : current);
    setSubmittingProposal(true);
    const commit = await onCommitProposal({ ...proposal, status: 'confirmed' });
    if (commit.ok) {
      setProposal((current) => current ? { ...current, status: 'committed' } : current);
      setStatus(commit.status === 'replayed' ? '军令已按既有回执恢复。' : '军令已提交，存档已确认。');
    } else {
      setStatus(commit.summary);
    }
    setSubmittingProposal(false);
  };

  const chooseImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAttachmentError('只支持图片附件。');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setAttachmentError('图片不能超过 8 MB。');
      return;
    }
    const next: AgentAttachment = {
      id: globalThis.crypto?.randomUUID?.() ?? `upload-${Date.now()}`,
      mediaType: 'image',
      name: file.name,
      source: 'player-upload',
    };
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAttachment(next);
    setObservation(createDegradedImageObservation(next));
    setPreviewUrl(URL.createObjectURL(file));
    setAttachmentError('');
  };

  const removeImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(undefined);
    setAttachment(undefined);
    setObservation(undefined);
    setAttachmentError('');
  };

  return <StudioShell title="军师助手" subtitle="REACT ADVISOR · AGENTIC RAG" onBack={onBack}>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="border border-white/10 bg-[#0c121d]">
        <header className="flex flex-wrap items-center gap-3 border-b border-white/10 px-5 py-4"><span className="grid size-10 place-items-center border border-[#c8aa65]/45 bg-[#111c2c] text-[#d5b66f]"><Bot className="size-5" /></span><div><h2 className="font-semibold text-white">向军师问策</h2><p className="text-xs text-white/40">问题先经过只读工具路由，不会直接改动周目状态</p></div><span className="ml-auto flex items-center gap-2 text-xs text-[#9ed4b0]"><ShieldCheck className="size-4" />只读模式</span></header>
        <div className="p-5"><div className="flex gap-2 border border-[#c8aa65]/30 bg-[#080d15] p-2"><input aria-label="军师问题" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void ask(); }} placeholder="例如：洛阳现在的归属与经营情况如何？" className="min-h-11 min-w-0 flex-1 bg-transparent px-2 text-sm text-white outline-none placeholder:text-white/25" />{loading ? <button type="button" onClick={cancelAsk} className="grid size-11 shrink-0 place-items-center border border-[#d98b72]/55 text-[#e4a07b] transition hover:bg-[#d98b72]/10" aria-label="停止本次问策" title="停止本次问策"><Square className="size-4 fill-current" /></button> : <button type="button" onClick={() => void ask()} disabled={!query.trim()} className="grid size-11 shrink-0 place-items-center bg-[#b1904c] text-[#080d15] transition hover:bg-[#d5b66f] disabled:cursor-not-allowed disabled:opacity-40" aria-label="询问军师" title="询问军师"><Search className="size-5" /></button>}</div>
          <div className="mt-2 flex min-h-5 items-center gap-2 text-[11px] text-white/40" role="status" aria-live="polite">{loading ? <LoaderCircle className="size-3.5 animate-spin text-[#d5b66f]" /> : null}<span>{status}</span></div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 border border-white/12 px-3 text-xs text-white/60 transition hover:border-[#c8aa65]/55 hover:text-[#e6ca83]">
              <ImagePlus className="size-4" />
              <span>{attachment ? '更换图片' : '添加图片观察'}</span>
              <input type="file" accept="image/*" onChange={chooseImage} className="sr-only" aria-label="添加图片附件" />
            </label>
            {attachment ? <div className="flex min-w-0 flex-1 items-center gap-2 border border-[#c8aa65]/25 bg-[#111c2c] px-2 py-1.5 text-xs text-white/60"><div className="size-8 shrink-0 overflow-hidden border border-white/10 bg-[#080d15]">{previewUrl ? <img src={previewUrl} alt="待观察的图片" className="size-full object-cover" /> : null}</div><span className="min-w-0 flex-1 truncate">{attachment.name}</span><button type="button" onClick={removeImage} className="grid size-8 shrink-0 place-items-center text-white/45 transition hover:text-[#e4a07b]" aria-label="移除图片附件" title="移除图片附件"><Trash2 className="size-4" /></button></div> : null}
          </div>
          {attachmentError ? <p role="alert" className="mt-2 text-xs text-[#e4a07b]">{attachmentError}</p> : null}
          {observation ? <section className="mt-3 border border-[#d4b366]/30 bg-[#111c2c] p-3" aria-label="图片观察结果"><div className="flex flex-wrap items-center gap-2"><span className="border border-[#d4b366]/45 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-[#e6ca83]">{observation.status === 'degraded' ? 'DEGRADED' : observation.status}</span><span className="text-xs text-white/55">观察候选 · 不写入状态</span><span className="ml-auto text-[10px] text-white/35">置信度 {Math.round((observation.candidates[0]?.confidence ?? 0) * 100)}%</span></div><p className="mt-2 text-xs leading-5 text-white/60">{observation.candidates[0]?.evidence}</p>{observation.candidates[0]?.uncertainties.map((item) => <p key={item} className="mt-1 text-[11px] text-white/40">不确定：{item}</p>)}{observation.warnings.map((warning) => <p key={warning} className="mt-2 border-l-2 border-[#e4a07b]/60 pl-2 text-[11px] leading-5 text-[#e4a07b]">{warning}</p>)}<div className="mt-3 flex flex-wrap gap-1.5 text-[10px] text-white/40"><span className="border border-white/10 px-1.5 py-1">视觉能力：{visionCapabilityLabel(visionHealth)}</span><span className="border border-white/10 px-1.5 py-1">附件：仅本次浏览会话</span><span className="border border-white/10 px-1.5 py-1">Trace：{observation.trace.completionReason}</span></div><div className="mt-3 flex items-center gap-2"><button type="button" disabled={observationDraft?.status !== 'available'} title={observationDraft?.status === 'blocked' ? observationDraft.reason : '将候选填入问策框，仍需你确认发送'} onClick={() => { if (observationDraft?.status === 'available') setQuery(observationDraft.question); }} className="inline-flex min-h-10 items-center gap-2 border border-white/15 px-3 text-xs text-white/65 transition hover:border-[#c8aa65]/55 hover:text-[#e6ca83] disabled:cursor-not-allowed disabled:opacity-40"><FileQuestion className="size-4" />转为问策草稿</button>{observationDraft?.status === 'blocked' ? <span className="text-[11px] text-white/35">{observationDraft.reason}</span> : null}</div></section> : null}
          <div className="mt-3 flex flex-wrap gap-2">{suggestions.map((item) => <button key={item} type="button" onClick={() => { setQuery(item); void ask(item); }} className="border border-white/10 px-3 py-2 text-xs text-white/50 transition hover:border-[#c8aa65]/50 hover:text-[#e6ca83]">{item}</button>)}</div>
        </div>
        {result?.promptTrace.status === 'fallback' ? <div className="flex items-center gap-3 border-t border-[#d4b366]/25 bg-[#171713] px-5 py-3"><p className="min-w-0 flex-1 text-xs leading-5 text-[#d9c58c]">模型服务本次未完成，当前答案来自本地证据摘要。</p><button type="button" onClick={() => void ask(query, true)} disabled={loading} className="inline-flex min-h-10 shrink-0 items-center gap-2 border border-[#d4b366]/40 px-3 text-xs text-[#e6ca83] transition hover:border-[#e6ca83] disabled:cursor-not-allowed disabled:opacity-40"><RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />重新尝试模型</button></div> : null}
        {result ? <div className="border-t border-white/10 p-5"><div className="flex items-center gap-2 text-xs tracking-[0.18em] text-[#b89d62]"><Sparkles className="size-4" />军师建议</div><p className="mt-4 whitespace-pre-wrap text-[15px] leading-7 text-[#dce5ee]">{result.answer}</p>{proposal ? <section className="mt-5 border border-[#c8aa65]/35 bg-[#101721] p-4" aria-label="军令提案"><div className="flex items-start gap-3"><span className="grid size-9 shrink-0 place-items-center border border-[#c8aa65]/45 bg-[#111c2c] text-[#e6ca83]"><ClipboardCheck className="size-4" /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-white">军令提案</h3><span className={`border px-2 py-0.5 text-[10px] ${proposal.status === 'committed' || proposalCheck?.valid ? 'border-[#8fbe9c]/45 text-[#a8d7ae]' : proposal.status === 'rejected' ? 'border-[#d98b72]/45 text-[#e4a07b]' : 'border-[#d4b366]/45 text-[#e6ca83]'}`}>{proposal.status === 'committed' ? '已提交' : proposal.status === 'confirmed' ? '提交中' : proposalCheck?.valid ? '等待确认' : proposalCheck?.status === 'expired' ? '已失效' : '未通过'}</span></div><p className="mt-2 text-sm leading-6 text-white/70">{proposal.summary}</p></div></div><div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs"><div className="border border-white/8 bg-[#0c121d] px-2 py-2 text-white/55">金 <strong className={result.simulation?.resourceDelta.gold && result.simulation.resourceDelta.gold < 0 ? 'ml-1 text-[#e4a07b]' : 'ml-1 text-[#9ed4b0]'}>{result.simulation?.resourceDelta.gold ?? 0}</strong></div><div className="border border-white/8 bg-[#0c121d] px-2 py-2 text-white/55">石 <strong className={result.simulation?.resourceDelta.grain && result.simulation.resourceDelta.grain < 0 ? 'ml-1 text-[#e4a07b]' : 'ml-1 text-[#9ed4b0]'}>{result.simulation?.resourceDelta.grain ?? 0}</strong></div><div className="border border-white/8 bg-[#0c121d] px-2 py-2 text-white/55">兵 <strong className={result.simulation?.resourceDelta.troops && result.simulation.resourceDelta.troops < 0 ? 'ml-1 text-[#e4a07b]' : 'ml-1 text-[#9ed4b0]'}>{result.simulation?.resourceDelta.troops ?? 0}</strong></div></div><div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-white/40"><span className="flex items-center gap-1"><Clock3 className="size-3" />revision {proposal.expectedRevision}</span><span>{proposal.status === 'committed' ? `已写入 revision ${proposal.expectedRevision + 1}` : proposalCheck?.valid ? `${remainingSeconds} 秒后失效` : proposalCheck?.reason}</span></div><div className="mt-4 flex gap-2"><button type="button" onClick={() => void confirmProposal()} disabled={!proposalCheck?.valid || proposal.status === 'confirmed' || proposal.status === 'committed' || submittingProposal} className="min-h-11 flex-1 bg-[#b1904c] px-3 text-sm font-medium text-[#080d15] transition hover:bg-[#d5b66f] disabled:cursor-not-allowed disabled:opacity-40">{submittingProposal ? '提交中…' : proposal.status === 'committed' ? '已提交' : proposal.status === 'confirmed' ? '提交中…' : '确认并提交'}</button><button type="button" onClick={() => { setProposal(undefined); setStatus('已撤回军令提案。'); }} disabled={submittingProposal || proposal.status === 'committed'} className="grid size-11 place-items-center border border-white/15 text-white/55 transition hover:border-[#d98b72]/60 hover:text-[#e4a07b] disabled:opacity-40" aria-label="撤回军令提案" title="撤回军令提案"><X className="size-4" /></button></div><p className="mt-3 text-[11px] leading-5 text-white/35">确认会复用现有领域 Command，并等待 Save ACK；Agent 不直接修改钱粮、兵力或存档。</p></section> : null}<div className="mt-5 flex flex-wrap gap-2 text-xs text-white/40"><span className="border border-white/10 px-2 py-1">{result.mode === 'llm' ? '模型路由' : '本地回退'}</span><span className="border border-white/10 px-2 py-1">{result.evidence.length} 份证据</span><span className="border border-white/10 px-2 py-1">{proposal?.status === 'committed' ? '已提交 Command' : '未执行写入'}</span></div></div> : <div className="border-t border-dashed border-white/10 px-5 py-16 text-center text-sm text-white/30"><Swords className="mx-auto mb-3 size-7 text-white/15" />{status}</div>}
      </section>
      <aside className="space-y-4"><section className="border border-[#8fbe9c]/25 bg-[#0c121d] p-4"><div className="flex items-center justify-between"><h3 className="font-semibold text-white">最近正式军令</h3><span className="text-[10px] text-[#9ed4b0]">SAVE ACK</span></div>{recentReceipt ? <><p className="mt-3 text-sm leading-6 text-white/70">{recentReceipt.summary}</p><p className="mt-2 text-[11px] text-white/40">{recentReceipt.factType} · revision {recentReceipt.resultRevision}</p></> : <p className="mt-3 text-xs leading-5 text-white/35">本周目尚无已确认并保存的军令。</p>}</section><section className="border border-white/10 bg-[#0c121d] p-4"><div className="flex items-center justify-between"><h3 className="font-semibold text-white">决策轨迹</h3><span className="text-xs text-white/30">{result?.model ?? 'LOCAL'}</span></div><div className="mt-4 space-y-2">{(result?.steps ?? [{ id: 'plan', label: '规划检索', detail: '等待问题', status: 'skipped' as const }]).map((step) => <div key={step.id} className="flex gap-3 border border-white/8 bg-[#101721] p-3"><CheckCircle2 className={step.status === 'completed' ? 'mt-0.5 size-4 shrink-0 text-[#9ed4b0]' : 'mt-0.5 size-4 shrink-0 text-white/20'} /><div><div className="text-sm text-white/75">{step.label}</div><div className="mt-1 text-xs leading-5 text-white/35">{step.detail}</div></div></div>)}</div></section><section className="border border-[#c8aa65]/20 bg-[#0c121d] p-4"><div className="flex items-center justify-between"><h3 className="font-semibold text-white">检索裁定</h3><span className="text-[10px] text-white/35">预算 {result ? `${result.retrieval.usedChars}/${result.retrieval.budgetChars}` : '—'}</span></div><p className="mt-3 text-xs leading-5 text-white/50">{result?.retrieval.policy ?? '实时状态优先，其他来源仅作参考。'}</p>{result ? <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-white/40"><span className="border border-white/10 px-1.5 py-1">检索轮次 {result.retrieval.rounds}/2</span><span className="border border-white/10 px-1.5 py-1">{result.retrieval.rewriteApplied ? '已使用查询改写' : '未触发查询改写'}</span><span className="border border-white/10 px-1.5 py-1">缓存 {result.retrieval.cache.status === 'hit' ? '命中' : result.retrieval.cache.status === 'miss' ? '未命中' : '绕过'}</span></div> : null}{result?.retrieval.queries.map((item, index) => <p key={`${index}-${item}`} className="mt-2 truncate text-[10px] text-white/35">第 {index + 1} 轮：{item}</p>)}{result?.retrieval.notes.map((note) => <p key={note} className="mt-2 border-l-2 border-[#c8aa65]/50 pl-2 text-xs leading-5 text-[#d5b66f]">{note}</p>)}{result?.retrieval.noHitSources.length ? <p className="mt-2 text-[10px] text-white/35">无命中来源：{result.retrieval.noHitSources.join('、')}</p> : null}{result?.retrieval.degradedSources.length ? <p className="mt-2 text-[#e4a07b]">降级来源：{result.retrieval.degradedSources.join('、')}</p> : null}{result?.retrieval.droppedIds.length ? <p className="mt-2 text-[10px] text-white/35">预算裁剪：{result.retrieval.droppedIds.join('、')}</p> : null}<p className="mt-2 text-[10px] text-white/35">缓存说明：{result?.retrieval.cache.reason ?? '未发起问答'}</p></section><section className="border border-white/10 bg-[#0c121d] p-4"><h3 className="font-semibold text-white">工具证据</h3><div className="mt-3 space-y-2">{result?.evidence.length ? result.evidence.map((item) => <div key={item.tool} className="border border-white/8 bg-[#101721]"><button type="button" onClick={() => setExpanded(expanded === item.tool ? undefined : item.tool)} className="flex min-h-12 w-full items-center gap-2 px-3 text-left text-sm text-white/70"><span className="grid size-6 place-items-center border border-[#c8aa65]/35 text-[#d5b66f]"><Search className="size-3" /></span><span className="min-w-0 flex-1 truncate">{item.title}</span><ChevronDown className={`size-4 transition ${expanded === item.tool ? 'rotate-180' : ''}`} /></button>{expanded === item.tool && <div className="border-t border-white/8 px-3 py-3"><div className="mb-3 flex flex-wrap gap-1.5 text-[10px] text-white/45"><span className="border border-white/10 px-1.5 py-1">来源：{item.sourceKind}</span><span className="border border-white/10 px-1.5 py-1">相关度：{item.score.toFixed(2)}</span><span className="border border-white/10 px-1.5 py-1">置信：{item.confidence}</span><span className="border border-white/10 px-1.5 py-1">成本：{item.budgetCost}</span></div><p className="whitespace-pre-wrap text-xs leading-5 text-white/55">{item.content}</p><p className="mt-2 text-[10px] text-[#b89d62]">来源：{item.source}</p><p className="mt-1 text-[10px] leading-4 text-white/35">理由：{item.reason}</p></div>}</div>) : <p className="py-8 text-center text-xs text-white/30">询问后显示工具返回的证据</p>}</div></section></aside>
      {result?.context.length ? <section className="lg:col-span-2 border border-white/10 bg-[#0c121d] px-4 py-3" aria-label="上下文来源 Trace"><div className="flex flex-wrap items-center gap-2 text-[10px] text-white/45"><span className="text-[#d5b66f]">CONTEXT TRACE</span>{result.context.map((trace) => <span key={trace.source} className="border border-white/10 px-2 py-1">{trace.source} · revision {trace.revision} · {trace.status} · {trace.usedChars}/{trace.budgetChars}</span>)}</div></section> : null}
      {result ? <section className="lg:col-span-2 border border-white/10 bg-[#0c121d] px-4 py-3" aria-label="模型请求 Trace"><div className="flex flex-wrap items-center gap-2 text-[10px] text-white/45"><span className="text-[#d5b66f]">PROMPT TRACE</span><span className="border border-white/10 px-2 py-1">revision {result.promptTrace.baseRevision}</span><span className="border border-white/10 px-2 py-1">{result.promptTrace.status}</span><span className="border border-white/10 px-2 py-1">缓存 {result.promptTrace.cache}</span>{result.promptTrace.attempts.map((attempt) => <span key={attempt.id} className="border border-white/10 px-2 py-1">{attempt.stage} · {attempt.status} · {attempt.messageCount} 条消息 · {attempt.inputChars} 字{attempt.failureCode ? ` · ${attempt.failureCode}` : ''}</span>)}</div></section> : null}
    </div>
  </StudioShell>;
}
