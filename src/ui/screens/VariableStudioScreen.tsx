import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Database, FileCode2, History, RefreshCw } from 'lucide-react';
import type { GameState } from '@/engine/state/schema';
import { listTurnSnapshots, type TurnSnapshot } from '@/storage/saveManager';
import { StudioShell } from './PromptStudioScreen';

export default function VariableStudioScreen({ saveId, state, onBack, onPrompt }: { saveId: string; state: GameState; onBack: () => void; onPrompt: () => void }) {
  const [snapshots, setSnapshots] = useState<TurnSnapshot[]>([]);
  const [selected, setSelected] = useState('current');
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['/']));
  const refresh = useCallback(async () => setSnapshots(await listTurnSnapshots(saveId)), [saveId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const selectedSnapshot = snapshots.find((item) => item.id === selected);
  const shownState = selectedSnapshot?.beforeState ?? state;
  const layers = [...snapshots].reverse();
  return <StudioShell title="变量系统" subtitle="STATE SNAPSHOTS" onBack={onBack} action={<button onClick={onPrompt} className="flex min-h-11 items-center gap-2 text-[#d5b66f]"><FileCode2 className="size-4" />变量提示词</button>}>
    <div className="grid min-h-[66vh] gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside className="border border-white/10 bg-[#0c121d]">
        <header className="flex items-center gap-3 border-b border-white/10 px-4 py-4"><History className="size-5 text-[#d5b66f]" /><div><h2 className="font-semibold text-white">状态时间线</h2><p className="text-xs text-white/35">每轮提交形成一层可追踪快照</p></div><button onClick={() => void refresh()} aria-label="刷新变量快照" title="刷新变量快照" className="ml-auto grid size-10 place-items-center text-white/50 hover:text-white"><RefreshCw className="size-4" /></button></header>
        <div className="max-h-[58vh] overflow-y-auto p-3">
          <SnapshotButton active={selected === 'current'} title="当前状态" sub={`${state.基础信息.年份}年${state.基础信息.月份}月 · 最新修订`} onClick={() => setSelected('current')} />
          {layers.map((snapshot) => <SnapshotButton key={snapshot.id} active={selected === snapshot.id} title={`回合 ${snapshot.turn} 前`} sub={new Date(snapshot.createdAt).toLocaleString('zh-CN')} onClick={() => setSelected(snapshot.id)} />)}
          {!layers.length && <p className="px-3 py-8 text-center text-sm text-white/35">完成第一轮 LLM 对话后，这里会开始累加历史层。</p>}
        </div>
      </aside>
      <section className="min-w-0 border border-white/10 bg-[#0c121d]">
        <header className="flex items-center gap-3 border-b border-white/10 px-5 py-4"><Database className="size-5 text-[#d5b66f]" /><div><h2 className="font-semibold text-white">数据快照</h2><p className="text-xs text-white/35">Schema 校验后的只读状态树 · 模型不可写字段仍由本地公式拥有</p></div></header>
        <div className="max-h-[58vh] overflow-auto bg-[#080d15] p-4 font-mono text-sm"><JsonTree value={shownState} path="/" depth={0} expanded={expanded} onToggle={(path) => setExpanded((current) => { const next = new Set(current); if (next.has(path)) next.delete(path); else next.add(path); return next; })} /></div>
      </section>
    </div>
  </StudioShell>;
}

function SnapshotButton({ active, title, sub, onClick }: { active: boolean; title: string; sub: string; onClick: () => void }) {
  return <button onClick={onClick} className={`mb-2 w-full border px-4 py-3 text-left ${active ? 'border-[#c8aa65]/65 bg-[#182438]' : 'border-white/8 bg-[#101721] hover:border-white/20'}`}><span className={active ? 'text-[#f0d58f]' : 'text-white/75'}>{title}</span><span className="mt-1 block text-xs text-white/35">{sub}</span></button>;
}

function JsonTree({ value, path, depth, expanded, onToggle }: { value: unknown; path: string; depth: number; expanded: Set<string>; onToggle: (path: string) => void }) {
  if (value === null || typeof value !== 'object') return <span className={typeof value === 'number' ? 'text-[#79b8df]' : 'text-[#b8ca9e]'}>{JSON.stringify(value)}</span>;
  const entries = Object.entries(value as Record<string, unknown>);
  const open = expanded.has(path) || depth === 0;
  return <div>{depth > 0 && <button onClick={() => onToggle(path)} className="flex min-h-8 items-center gap-1 text-[#d7bd7a]">{open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}<span>{Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`}</span></button>}{open && <div className={depth ? 'ml-4 border-l border-white/8 pl-3' : ''}>{entries.map(([key, child]) => { const childPath = `${path}${path.endsWith('/') ? '' : '/'}${key}`; const complex = child !== null && typeof child === 'object'; return <div key={childPath} className="min-h-8"><span className="mr-2 text-[#8d9bae]">{key}:</span>{complex ? <JsonTree value={child} path={childPath} depth={depth + 1} expanded={expanded} onToggle={onToggle} /> : <JsonTree value={child} path={childPath} depth={depth + 1} expanded={expanded} onToggle={onToggle} />}</div>; })}</div>}</div>;
}
