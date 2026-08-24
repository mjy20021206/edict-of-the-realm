import { useCallback, useEffect, useMemo, useState } from 'react';
import { BrainCircuit, Database, LoaderCircle, Save, Search, Trash2, VectorSquare } from 'lucide-react';
import { DEFAULT_MEMORY_CONFIG, retrieveMemories, type MemoryConfig, type MemoryRecord } from '@/engine/memory/memoryEngine';
import { embedRemote, getEmbeddingHealth, type EmbeddingHealth } from '@/engine/memory/embeddingClient';
import { deleteMemory, listMemories, loadMemoryConfig, saveMemoryConfig } from '@/storage/memoryRepository';
import { flushMemoryRagOutbox } from '@/engine/memory/memoryRagSync';
import { StudioShell } from './PromptStudioScreen';

export default function MemoryStudioScreen({ saveId, onBack }: { saveId: string; onBack: () => void }) {
  const [records, setRecords] = useState<MemoryRecord[]>([]);
  const [config, setConfig] = useState<MemoryConfig>(DEFAULT_MEMORY_CONFIG);
  const [query, setQuery] = useState('');
  const [queryVector, setQueryVector] = useState<number[]>();
  const [querying, setQuerying] = useState(false);
  const [health, setHealth] = useState<EmbeddingHealth>();
  const [remoteStatus, setRemoteStatus] = useState<{ state: 'idle' | 'testing' | 'online' | 'error'; dimensions?: number; message?: string }>({ state: 'idle' });
  const [status, setStatus] = useState('载入中');
  const refresh = useCallback(async () => {
    const [items, cfg, service] = await Promise.all([
      listMemories(saveId),
      loadMemoryConfig(saveId),
      getEmbeddingHealth().catch(() => undefined),
    ]);
    setRecords(items); setConfig(cfg); setHealth(service); setStatus('已载入');
  }, [saveId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    setQueryVector(undefined);
    if (!query.trim() || !config.vectorSearch || !records.some((record) => record.embeddingModel !== 'local-feature-v1')) return () => controller.abort();
    setQuerying(true);
    const timer = window.setTimeout(() => {
      void embedRemote([query], controller.signal)
        .then((result) => setQueryVector(result.vectors[0]))
        .catch(() => setQueryVector(undefined))
        .finally(() => setQuerying(false));
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); setQuerying(false); };
  }, [query, config.vectorSearch, records]);
  const hits = useMemo(() => retrieveMemories(records, query, config, queryVector), [records, query, config, queryVector]);
  const save = async () => { await saveMemoryConfig(saveId, config); setStatus('配置已保存'); };
  const testConnection = async () => {
    setRemoteStatus({ state: 'testing' });
    try {
      const result = await embedRemote(['三国记忆服务连接测试']);
      setRemoteStatus({ state: 'online', dimensions: result.dimensions });
    } catch (error) {
      setRemoteStatus({ state: 'error', message: error instanceof Error ? error.message : '连接失败' });
    }
  };
  const remove = async (id: string) => { await deleteMemory(id); void flushMemoryRagOutbox().catch(() => undefined); await refresh(); };
  return <StudioShell title="记忆系统" subtitle="RETRIEVAL AUGMENTED MEMORY" onBack={onBack} action={<button onClick={() => void save()} className="flex min-h-11 items-center gap-2 text-[#d5b66f]"><Save className="size-4" />保存配置</button>}>
    <section className="border border-white/10 bg-[#0c121d]">
      <header className="flex flex-wrap items-center gap-3 border-b border-white/10 px-5 py-4"><BrainCircuit className="size-5 text-[#d5b66f]" /><div><h2 className="font-semibold text-white">检索增强配置</h2><p className="text-xs text-white/35">摘要保存、向量化与混合召回按周目隔离</p></div><label className="ml-auto flex min-h-11 items-center gap-3 text-sm text-white/65"><input type="checkbox" checked={config.enabled} onChange={(e) => setConfig((c) => ({ ...c, enabled: e.target.checked }))} />启用记忆</label></header>
      <div className="grid gap-px bg-white/8 md:grid-cols-4">
        <Metric icon={Search} label="记忆检索" value={`${records.length} 条`} active={config.enabled} />
        <Metric icon={Save} label="摘要保存" value={config.autoSummarize ? '每轮自动' : '已关闭'} active={config.autoSummarize} />
        <Metric icon={VectorSquare} label="向量化" value={remoteStatus.state === 'online' ? `${health?.model ?? 'REMOTE'} · ${remoteStatus.dimensions}D` : 'LOCAL 128D · 可回退'} active={config.vectorSearch} />
        <Metric icon={Database} label="向量仓库" value="IndexedDB" active />
      </div>
      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div>
          <label className="text-sm text-white/60" htmlFor="memory-query">手动检索测试</label>
          <div className="mt-2 flex border border-white/12 bg-[#080d15]"><Search className="ml-3 mt-3.5 size-4 text-white/35" /><input id="memory-query" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="输入人物、地点或事件" className="min-h-11 min-w-0 flex-1 bg-transparent px-3 outline-none" />{querying && <LoaderCircle className="mr-3 mt-3.5 size-4 animate-spin text-[#d5b66f]" />}</div>
          <div className="mt-4 max-h-[40vh] space-y-2 overflow-y-auto">
            {(query ? hits.map((hit) => ({ ...hit.record, score: hit.score, vectorScore: hit.vectorScore, keywordScore: hit.keywordScore })) : records.map((record) => ({ ...record, score: null, vectorScore: null, keywordScore: null }))).map((record) => <article key={record.id} className="border border-white/10 bg-[#101721] p-4"><div className="flex items-start gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2 text-xs text-white/35"><span>回合 {record.turn}</span><span>{new Date(record.createdAt).toLocaleString('zh-CN')}</span><span className="text-[#d5b66f]">{record.embeddingModel} · {record.embedding.length}D</span>{record.score !== null && <span>总分 {record.score.toFixed(3)} / 词 {record.keywordScore?.toFixed(3)} / 向量 {record.vectorScore?.toFixed(3)}</span>}</div><p className="mt-2 text-sm leading-6 text-[#cbd4df]">{record.summary}</p></div><button onClick={() => void remove(record.id)} aria-label="删除记忆" title="删除记忆" className="grid size-10 shrink-0 place-items-center text-white/35 hover:text-[#df8e7d]"><Trash2 className="size-4" /></button></div></article>)}
            {!records.length && <div className="border border-dashed border-white/15 px-5 py-12 text-center text-sm text-white/35">完成 LLM 对话后，摘要与向量会自动写入这里。</div>}
            {query && records.length > 0 && !hits.length && <div className="px-5 py-10 text-center text-sm text-white/35">没有达到当前阈值的记忆。</div>}
          </div>
        </div>
        <aside className="space-y-4 border border-white/10 bg-[#080d15] p-4">
          <h3 className="font-semibold text-white">召回参数</h3>
          <button type="button" onClick={() => void testConnection()} disabled={!health?.configured || remoteStatus.state === 'testing'} className="flex min-h-11 w-full items-center justify-center gap-2 border border-[#c8aa65]/35 text-sm text-[#d5b66f] hover:border-[#c8aa65]/70 disabled:cursor-not-allowed disabled:opacity-40">{remoteStatus.state === 'testing' && <LoaderCircle className="size-4 animate-spin" />}测试 Embedding 连接</button>
          <Toggle label="自动摘要" checked={config.autoSummarize} onChange={(value) => setConfig((c) => ({ ...c, autoSummarize: value }))} />
          <Toggle label="向量余弦重排" checked={config.vectorSearch} onChange={(value) => setConfig((c) => ({ ...c, vectorSearch: value }))} />
          <Range label={`召回数量 ${config.topK}`} min={1} max={8} value={config.topK} onChange={(value) => setConfig((c) => ({ ...c, topK: value }))} />
          <Range label={`最低相关度 ${config.minScore.toFixed(2)}`} min={0} max={0.6} step={0.01} value={config.minScore} onChange={(value) => setConfig((c) => ({ ...c, minScore: value }))} />
          <Range label={`注入预算 ${config.maxContextChars} 字符`} min={400} max={3000} step={100} value={config.maxContextChars} onChange={(value) => setConfig((c) => ({ ...c, maxContextChars: value }))} />
          <p className="border-t border-white/10 pt-4 text-xs leading-5 text-white/35">{remoteStatus.state === 'online' ? `SiliconFlow 在线，使用 ${health?.model} · ${remoteStatus.dimensions}D。密钥仅存在于本机 Node 代理。` : health?.configured ? `SiliconFlow ${health.model} 已配置，点击上方按钮进行真实连接测试。` : '远程 Embedding 未配置，当前使用确定性本地特征向量回退。'}</p>
          {remoteStatus.state === 'error' && <p className="text-xs leading-5 text-[#df8e7d]">{remoteStatus.message}</p>}
          <p className="text-xs text-[#b89d62]">{status}</p>
        </aside>
      </div>
    </section>
  </StudioShell>;
}

function Metric({ icon: Icon, label, value, active }: { icon: typeof Search; label: string; value: string; active: boolean }) { return <div className="bg-[#101721] p-5"><Icon className={active ? 'size-5 text-[#d5b66f]' : 'size-5 text-white/25'} /><div className="mt-5 text-lg font-semibold text-white">{label}</div><div className="mt-1 text-xs text-white/40">{value}</div></div>; }
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="flex min-h-11 items-center justify-between gap-3 text-sm text-white/65"><span>{label}</span><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /></label>; }
function Range({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step?: number; value: number; onChange: (value: number) => void }) { return <label className="block text-sm text-white/60"><span>{label}</span><input type="range" className="mt-3 w-full" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>; }
