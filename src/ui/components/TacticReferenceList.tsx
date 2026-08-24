import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getTacticReference } from '@/content/san14Reference';

type TacticItem = { 名称: string; 类型: string; 效果描述: string };

export function TacticReferenceList({ tactics, tone = 'dark' }: { tactics: TacticItem[]; tone?: 'dark' | 'blue' }) {
  const [selected, setSelected] = useState<TacticItem>();
  const [isClosing, setIsClosing] = useState(false);
  const reference = selected ? getTacticReference(selected.名称) : undefined;
  const dismiss = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => { setSelected(undefined); setIsClosing(false); }, 170);
  }, [isClosing]);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dismiss, selected]);

  return <>
    <div className="flex flex-wrap gap-2">
      {tactics.map((item) => <button
        key={item.名称}
        type="button"
        title="点击查看战法效果"
        aria-label={`查看${item.名称}战法效果`}
        onClick={() => { setIsClosing(false); setSelected(item); }}
        className={tone === 'blue'
          ? 'border border-[#557eab]/55 bg-[#112238] px-2 py-1 text-xs text-[#d1e0ee] transition hover:border-[#d8bc79] hover:bg-[#19324e] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e2c477]'
          : 'border border-[#b99a58]/50 bg-[#1a1410]/70 px-2 py-1 text-xs text-[#e6d7b9] transition hover:border-[#e8cd80] hover:bg-[#2b2118] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e2c477]'}
      >{item.名称}</button>)}
    </div>

    {selected ? <div
      className={`page-layer-backdrop fixed inset-0 z-[80] grid place-items-center bg-black/75 p-4 backdrop-blur-sm ${isClosing ? 'page-layer-backdrop--closing' : ''}`}
      onMouseDown={(event) => { if (event.target === event.currentTarget) dismiss(); }}
    >
      <section role="dialog" aria-modal="true" aria-label={`${selected.名称}战法效果`} className={`page-layer-panel max-h-[88vh] w-full max-w-xl overflow-y-auto border border-[#c8aa65]/55 bg-[#08111c] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.65)] sm:p-6 ${isClosing ? 'page-layer-panel--closing' : ''}`}>
        <header className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div><p className="text-[10px] tracking-[0.24em] text-[#a68c53]">SAN14 TACTIC REFERENCE</p><h2 className="mt-1 text-xl font-semibold text-[#f0d58f]">{selected.名称}</h2></div>
          <button type="button" aria-label="关闭战法详情" title="关闭战法详情" onClick={dismiss} className="grid size-10 shrink-0 border border-white/12 text-white/55 transition hover:border-[#d8bc79]/70 hover:text-white"><X className="size-4" /></button>
        </header>
        <div className="mt-4 grid grid-cols-2 gap-px border border-white/10 bg-white/10 text-xs sm:grid-cols-4">
          <div className="bg-[#0b1624] p-3"><span className="text-white/35">类别</span><strong className="mt-1 block text-[#dbe6f0]">{reference?.system ?? selected.类型 ?? '战法'}</strong></div>
          <div className="bg-[#0b1624] p-3"><span className="text-white/35">属性</span><strong className="mt-1 block text-[#dbe6f0]">{reference?.attribute ?? '—'}</strong></div>
          <div className="bg-[#0b1624] p-3"><span className="text-white/35">范围</span><strong className="mt-1 block text-[#dbe6f0]">{reference?.radius ?? '—'}</strong></div>
          <div className="bg-[#0b1624] p-3"><span className="text-white/35">冷却</span><strong className="mt-1 block text-[#dbe6f0]">{reference?.cooldown ?? '—'}</strong></div>
        </div>
        <div className="mt-5 border-l-2 border-[#c9a951] bg-[#0c1826] px-4 py-3">
          <h3 className="text-sm text-[#d7bd78]">具体效果</h3>
          {reference?.effects.length ? <ul className="mt-2 space-y-2 text-sm leading-6 text-[#d8e1ea]">{reference.effects.map((effect) => <li key={effect}>· {effect}</li>)}</ul> : <p className="mt-2 text-sm leading-6 text-[#c8d2dc]">{selected.效果描述 || '暂无详细说明。'}</p>}
        </div>
        {reference?.damageFactors.length ? <p className="mt-4 text-xs text-white/55">伤害倍率：<span className="text-[#e0c57c]">{reference.damageFactors.join(' / ')}</span></p> : null}
        {reference?.notes.length ? <div className="mt-4 border-t border-white/10 pt-4"><h3 className="text-xs text-white/45">资料备注</h3><ul className="mt-2 space-y-1 text-xs leading-5 text-white/45">{reference.notes.map((note) => <li key={note}>· {note}</li>)}</ul></div> : null}
      </section>
    </div> : null}
  </>;
}
