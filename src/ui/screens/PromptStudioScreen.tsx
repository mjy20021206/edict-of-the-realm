import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, FileCode2, RotateCcw, Save } from 'lucide-react';
import { defaultPromptProfile, loadPromptProfile, savePromptProfile, type PromptProfile } from '@/storage/promptRepository';

type Tab = 'mainPrompt' | 'narrativePrompt' | 'writebackPrompt';
const tabs: { id: Tab; label: string; hint: string }[] = [
  { id: 'mainPrompt', label: '正文与变量', hint: '单模型模式：叙事并输出受控 JSONPatch' },
  { id: 'narrativePrompt', label: '纯叙事', hint: '双模型模式：只负责正文与选项' },
  { id: 'writebackPrompt', label: '变量系统', hint: '独立解析正文并生成变量更新' },
];

export default function PromptStudioScreen({ saveId, onBack, initialTab = 'mainPrompt', backLabel }: { saveId: string; onBack: () => void; initialTab?: Tab; backLabel?: string }) {
  const [profile, setProfile] = useState<PromptProfile>(defaultPromptProfile());
  const [tab, setTab] = useState<Tab>(initialTab);
  const [status, setStatus] = useState('载入中');
  useEffect(() => { void loadPromptProfile(saveId).then((value) => { setProfile(value); setStatus('已载入当前周目配置'); }); }, [saveId]);
  const active = tabs.find((item) => item.id === tab)!;
  const save = async () => { await savePromptProfile(saveId, profile); setStatus('已保存，下一轮对话生效'); };
  return <StudioShell title="提示词编译台" subtitle="PROMPT PIPELINE" onBack={onBack} backLabel={backLabel} action={<button onClick={() => void save()} className="flex min-h-11 items-center gap-2 text-[#d5b66f]"><Save className="size-4" />保存配置</button>}>
    <div className="grid min-h-[65vh] gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="border border-white/10 bg-[#0c121d] p-3">
        <p className="px-3 py-2 text-xs tracking-[0.22em] text-white/35">装配管线</p>
        {tabs.map((item) => <button key={item.id} onClick={() => setTab(item.id)} className={`mt-2 w-full border px-4 py-4 text-left transition ${tab === item.id ? 'border-[#c8aa65]/65 bg-[#182438] text-white' : 'border-white/8 bg-[#111823] text-white/60 hover:border-white/20'}`}><span className="flex items-center gap-2 font-medium"><FileCode2 className="size-4 text-[#d5b66f]" />{item.label}</span><span className="mt-2 block text-xs leading-5 text-white/35">{item.hint}</span></button>)}
        <div className="mt-5 border-t border-white/10 px-3 pt-4 text-xs leading-5 text-white/40">正文与变量、纯叙事、变量解析是三个独立编译入口。状态投影与 RAG 记忆在运行时追加，不写死在编辑内容里。</div>
      </aside>
      <section className="flex min-w-0 flex-col border border-white/10 bg-[#0c121d]">
        <header className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3"><div><h2 className="font-semibold text-white">{active.label}</h2><p className="text-xs text-white/40">{active.hint}</p></div><div className="ml-auto flex gap-2"><button title="复制提示词" aria-label="复制提示词" onClick={() => void navigator.clipboard.writeText(profile[tab])} className="grid size-10 place-items-center border border-white/10 text-white/55 hover:text-white"><Copy className="size-4" /></button><button title="恢复默认" aria-label="恢复默认" onClick={() => setProfile((p) => ({ ...p, [tab]: defaultPromptProfile()[tab] }))} className="grid size-10 place-items-center border border-white/10 text-white/55 hover:text-white"><RotateCcw className="size-4" /></button></div></header>
        <textarea aria-label={`${active.label}内容`} value={profile[tab]} onChange={(event) => { setProfile((p) => ({ ...p, [tab]: event.target.value })); setStatus('有未保存修改'); }} spellCheck={false} className="min-h-[30rem] flex-1 resize-y bg-[#080d15] p-5 font-mono text-sm leading-7 text-[#cbd4df] outline-none focus:ring-1 focus:ring-inset focus:ring-[#c8aa65]/60" />
        <footer className="flex items-center gap-2 border-t border-white/10 px-4 py-3 text-xs text-white/40"><Check className="size-4 text-[#d5b66f]" />{status}<span className="ml-auto">{profile[tab].length.toLocaleString('zh-CN')} 字符</span></footer>
      </section>
    </div>
  </StudioShell>;
}

export function StudioShell({ title, subtitle, onBack, backLabel = '返回中枢', action, children }: { title: string; subtitle: string; onBack: () => void; backLabel?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <div className="min-h-dvh bg-[#070b12] text-[#dce3eb]"><div className="fixed inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(42,61,87,0.2),transparent_38%)]" /><div className="relative mx-auto max-w-[1420px] px-4 py-8 sm:px-8"><header className="mb-7 text-center"><p className="text-[10px] tracking-[0.34em] text-[#9f8854]">{subtitle}</p><h1 className="mt-2 text-3xl font-semibold text-white">{title}</h1></header>{children}<footer className="mt-5 flex items-center justify-between"><button onClick={onBack} className="flex min-h-11 items-center gap-2 text-white/55 hover:text-white"><ArrowLeft className="size-5" />{backLabel}</button>{action}</footer></div></div>;
}
