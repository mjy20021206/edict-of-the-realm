import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDownWideNarrow, ArrowLeft, BookOpenText, ChevronDown, MapPin, PenLine, Search, ScrollText, Shield, SlidersHorizontal, Square, UserRound, UsersRound } from 'lucide-react';
import type { GameState } from '@/engine/state/schema';
import { avatarUrl, getCharacterAsset } from '@/content/portrait';
import { parseNarrativeSegments } from '@/engine/narrativeSegments';
import { createPeopleViewModel, filterAndSortPeople, peopleFactionOptions, type PeopleSortKey, type PersonViewModel } from '@/ui/models/peopleViewModel';
import type { CharacterArchive } from '@/content/characterArchive';

type ChatMessage = { role: 'user' | 'assistant'; content: string; streaming?: boolean; error?: boolean };

type GameScreenProps = {
  state: GameState;
  messages: ChatMessage[];
  isGenerating: boolean;
  error?: string | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onBack: () => void;
};

/**
 * Display-only model for the narrative renderer. `kind` comes from the
 * output contract (parseNarrativeSegments over 【人名】对白 formats),
 * never from UI text-pattern guessing.
 */
type NarrativeBlock =
  | { id: string; kind: 'narration'; content: string }
  | { id: string; kind: 'dialogue'; content: string; speaker: { name: string; avatarUrl?: string } };

type GamePanel = 'chronicle' | 'people';

/**
 * 叙事页：左导航 / 中央岁月史录 / 右角色侧栏。
 * 旧策略 HUD 已清理；本页承接叙事阅读与一次输入到生成的最小交互，
 * 对话块由引擎解析器按输出契约分派，视图层不做文本猜测。
 */
export default function GameScreenReset({ state, messages, isGenerating, error, onSend, onStop, onBack }: GameScreenProps) {
  const characterAsset = getCharacterAsset(state.主角.姓名);
  const pendingEdicts = Object.values(state.任务).filter((task) => ['待接受', '进行中', '执行中', '可结算', '待结算'].includes(task.状态)).length;
  const [draft, setDraft] = useState('');
  const [activePanel, setActivePanel] = useState<GamePanel>('chronicle');
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const submit = () => {
    const trimmed = draft.trim();
    if (!trimmed || isGenerating) return;
    onSend(trimmed);
    setDraft('');
  };

  return (
    <main className="min-h-dvh bg-[#e9d9b2] p-3 text-[#382d23] sm:p-5 lg:p-6" aria-label="游玩界面">
      <div className="grid min-h-[calc(100dvh-1.5rem)] grid-cols-1 gap-3 lg:min-h-[calc(100dvh-3rem)] lg:grid-cols-[13rem_minmax(0,1fr)_18rem] lg:gap-4">
        <aside className="order-3 flex min-h-0 flex-col rounded-lg border border-[#8c693b]/30 bg-[#f8efd8]/90 p-3 shadow-[0_12px_32px_rgba(64,43,18,0.12)] lg:order-1 lg:p-4">
          <div className="flex items-center gap-2 border-b border-[#8c693b]/20 pb-3">
            <ScrollText className="size-4 text-[#986139]" />
            <h2 className="font-['STKaiti','KaiTi',serif] text-lg font-semibold">游玩导航</h2>
          </div>
          <nav className="mt-3 flex gap-2 lg:flex-col" aria-label="游玩导航">
            <button type="button" onClick={() => setActivePanel('chronicle')} aria-current={activePanel === 'chronicle' ? 'page' : undefined} className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b98842] ${activePanel === 'chronicle' ? 'bg-[#824b35] text-[#fff5dd]' : 'border border-[#8c693b]/25 bg-[#fff8e8] text-[#5a432d] hover:bg-[#fffdf4]'}`}>
              <BookOpenText className="size-4" />
              叙事
            </button>
            <button type="button" onClick={() => setActivePanel('people')} aria-current={activePanel === 'people' ? 'page' : undefined} className={`inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b98842] ${activePanel === 'people' ? 'bg-[#824b35] text-[#fff5dd]' : 'border border-[#8c693b]/25 bg-[#fff8e8] text-[#5a432d] hover:bg-[#fffdf4]'}`}>
              <UsersRound className="size-4" />
              人物
            </button>
          </nav>
          <button type="button" onClick={onBack} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border border-[#8c693b]/35 bg-[#fff8e8] px-3 text-sm text-[#5a432d] transition hover:border-[#8c693b]/70 hover:bg-[#fffdf4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b98842] lg:mt-auto">
            <ArrowLeft className="size-4" />
            返回中枢
          </button>
        </aside>

        <section className="order-1 flex min-h-[52dvh] flex-col overflow-hidden rounded-lg border border-[#8c693b]/30 bg-[#fdf6e6] shadow-[0_12px_32px_rgba(64,43,18,0.12)] lg:order-2 lg:min-h-0" aria-labelledby={activePanel === 'chronicle' ? 'narrative-title' : 'people-title'}>
          {activePanel === 'people' ? <PeoplePanel state={state} /> : <>
          <header className="relative flex min-h-[4.75rem] shrink-0 items-center justify-center border-b border-[#8c693b]/20 px-5 py-4 sm:px-7">
            <span className="absolute left-5 grid size-9 place-items-center rounded-md bg-[#ead3a0] text-[#8a5431] sm:left-7"><BookOpenText className="size-4" /></span>
            <div className="text-center"><p className="text-[10px] tracking-[0.22em] text-[#9a7650]">CHRONICLE</p><h1 id="narrative-title" className="mt-0.5 font-['STKaiti','KaiTi',serif] text-2xl font-semibold">岁月史录</h1></div>
          </header>

          <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-9 sm:py-8" aria-label="岁月史录正文" aria-live="polite">
            {messages.length === 0
              ? <div className="flex h-full min-h-48 items-center justify-center"><div className="text-center text-[#8e7253]"><ScrollText className="mx-auto size-10 text-[#b68a56]/75" /><p className="mt-4 font-['STKaiti','KaiTi',serif] text-xl">卷轴尚未展开</p><p className="mt-1 text-sm">写下你的第一个举动，故事由此开始。</p></div></div>
              : <div className="mx-auto max-w-3xl space-y-5">
                  {messages.map((message, index) => message.role === 'user'
                    ? <PlayerTrace key={index} content={message.content} />
                    : <ChronicleEntry key={index} message={message} />)}
                </div>}
          </div>

          {error && <p role="alert" className="shrink-0 border-t border-[#b77a56]/25 bg-[#f6e3d4]/70 px-5 py-2 text-xs text-[#9b2f28] sm:px-7">{error}</p>}

          <form className="flex shrink-0 items-end gap-3 border-t border-[#8c693b]/20 bg-[#f3e3bf]/65 px-4 py-3 sm:px-6" onSubmit={(event) => event.preventDefault()}>
            <textarea
              aria-label="编绘历史"
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }}
              disabled={isGenerating}
              placeholder="请编绘你的历史（Enter 发送，Shift+Enter 换行）"
              className="min-h-14 flex-1 resize-none rounded-md border border-[#9c7847]/35 bg-[#fffaed]/90 px-3 py-2.5 text-sm leading-6 text-[#443021] outline-none placeholder:text-[#a99170] focus:border-[#9b673d] focus:ring-2 focus:ring-[#b98842]/20 disabled:opacity-60"
            />
            {isGenerating
              ? <button type="button" onClick={onStop} aria-label="停止生成" title="停止生成" className="grid size-12 shrink-0 place-items-center rounded-md border border-[#8b5b36]/55 bg-[#fff6df] text-[#814b2e] transition hover:border-[#76401f] hover:bg-[#f3dfb5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b98842]"><Square className="size-5" /></button>
              : <button type="button" onClick={submit} disabled={!draft.trim()} aria-label="发送" title="发送" className="grid size-12 shrink-0 place-items-center rounded-md border border-[#8b5b36]/55 bg-[#fff6df] text-[#814b2e] transition hover:border-[#76401f] hover:bg-[#f3dfb5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b98842] disabled:opacity-45"><PenLine className="size-5" /></button>}
          </form>
          </>}
        </section>

        <aside className="order-2 min-h-0 rounded-lg border border-[#8c693b]/30 bg-[#f8efd8]/90 p-4 shadow-[0_12px_32px_rgba(64,43,18,0.12)] lg:order-3">
          <ProfilePortrait name={state.主角.姓名} source={characterAsset.portraitUrl} position={characterAsset.portraitPosition} />
          <div className="mt-4 text-center">
            <h2 className="font-['STKaiti','KaiTi',serif] text-3xl font-semibold tracking-[0.16em] text-[#4a2f20]">{state.主角.姓名}</h2>
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#8a5b35]/35 bg-[#e7d0a3]/75 px-4 py-1.5 font-['STKaiti','KaiTi',serif] text-base tracking-[0.18em] text-[#653d25] shadow-[inset_0_1px_rgba(255,248,222,0.8),0_3px_10px_rgba(83,48,20,0.12)]"><span className="size-1.5 rounded-full bg-[#9d4d35]" />{state.武将能力.主义}</p>
          </div>
          <div className="mt-6 flex justify-center">
            <div className="edict-token" aria-label={`当前军令 ${pendingEdicts} 条`} title="当前待处理军令数（由任务状态派生）">
              <span className="edict-token__seal">令</span>
              <span className="edict-token__copy"><i>军令</i><b>{pendingEdicts}</b></span>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}

function PeoplePanel({ state }: { state: GameState }) {
  const people = useMemo(() => createPeopleViewModel(state), [state]);
  const factions = useMemo(() => peopleFactionOptions(people), [people]);
  const [query, setQuery] = useState('');
  const [factionLeader, setFactionLeader] = useState<string | '全部'>('全部');
  const [sortKey, setSortKey] = useState<PeopleSortKey>('统率');
  const [selectedId, setSelectedId] = useState<string>();
  const [openGroups, setOpenGroups] = useState({ protagonist: true, onScene: true, offScene: false });
  const [controlMode, setControlMode] = useState<'filter' | 'sort' | null>(null);
  const onScenePeople = useMemo(() => filterAndSortPeople(people, { presence: 'onScene', query, factionLeader, sortKey }), [people, query, factionLeader, sortKey]);
  const offScenePeople = useMemo(() => filterAndSortPeople(people, { presence: 'offScene', query, factionLeader: '全部', sortKey: '统率' }), [people, query]);
  const protagonist = onScenePeople.find((person) => person.recordKind === 'protagonist');
  const activePeople = onScenePeople.filter((person) => person.recordKind !== 'protagonist');
  const selected = people.find((person) => person.id === selectedId) ?? protagonist ?? activePeople[0] ?? offScenePeople[0];

  useEffect(() => {
    if (factionLeader !== '全部' && !factions.includes(factionLeader)) setFactionLeader('全部');
  }, [factionLeader, factions]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#fdf6e6]" aria-label="人物">
      <header className="relative flex min-h-[4.75rem] shrink-0 items-center justify-center border-b border-[#8c693b]/20 px-5 py-4 sm:px-7">
        <span className="absolute left-5 grid size-9 place-items-center rounded-md bg-[#ead3a0] text-[#8a5431] sm:left-7"><UsersRound className="size-4" /></span>
        <div className="text-center"><p className="text-[10px] tracking-[0.22em] text-[#9a7650]">PERSONAE</p><h1 id="people-title" className="mt-0.5 font-['STKaiti','KaiTi',serif] text-2xl font-semibold">人物</h1></div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="min-h-0 border-b border-[#8c693b]/20 bg-[#f6ebd1]/70 p-3 sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-4" aria-label="人物名录">
          <label className="relative block">
            <span className="sr-only">搜索角色</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#9a7650]" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索角色" className="min-h-10 w-full rounded-md border border-[#8c693b]/30 bg-[#fffaf0] py-2 pl-9 pr-3 text-sm text-[#4b3727] outline-none placeholder:text-[#aa936f] focus:border-[#9b673d] focus:ring-2 focus:ring-[#b98842]/20" />
          </label>
          <div className="mt-3 space-y-2.5">
            <PeopleRosterGroup title="主角" count={protagonist ? 1 : 0} open={openGroups.protagonist} onToggle={() => setOpenGroups((groups) => ({ ...groups, protagonist: !groups.protagonist }))}>
              {protagonist && <PersonRosterButton person={protagonist} selected={selected?.id === protagonist.id} onSelect={() => setSelectedId(protagonist.id)} />}
            </PeopleRosterGroup>

            <PeopleRosterGroup title="在场人物" count={activePeople.length} open={openGroups.onScene} onToggle={() => setOpenGroups((groups) => ({ ...groups, onScene: !groups.onScene }))} action={<button type="button" onClick={(event) => { event.stopPropagation(); setControlMode((mode) => mode ? null : 'filter'); }} aria-label="在场人物筛选与排序" title="筛选与排序" className={`grid size-7 place-items-center rounded-md border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b98842] ${controlMode ? 'border-[#9b673d]/65 bg-[#ead09a] text-[#75421f]' : 'border-[#8c693b]/25 bg-[#fffaf0] text-[#856344] hover:border-[#9b673d]/55 hover:bg-[#fffdf4]'}`}><SlidersHorizontal className="size-3.5" /></button>}>
              {controlMode && <div className="mb-3 rounded-md border border-[#9b673d]/30 bg-[#fff8e8] p-2 shadow-[0_8px_18px_rgba(76,49,21,0.12)]"><div className="grid grid-cols-2 gap-1"><button type="button" onClick={() => setControlMode('filter')} aria-pressed={controlMode === 'filter'} className={`min-h-8 rounded px-1 text-xs transition ${controlMode === 'filter' ? 'bg-[#824b35] text-[#fff6df]' : 'text-[#755439] hover:bg-[#f1e1ba]'}`}><Shield className="mr-1 inline size-3" />筛选</button><button type="button" onClick={() => setControlMode('sort')} aria-pressed={controlMode === 'sort'} className={`min-h-8 rounded px-1 text-xs transition ${controlMode === 'sort' ? 'bg-[#824b35] text-[#fff6df]' : 'text-[#755439] hover:bg-[#f1e1ba]'}`}><ArrowDownWideNarrow className="mr-1 inline size-3" />排序</button></div>{controlMode === 'filter' ? <label className="mt-2 block"><span className="sr-only">按势力筛选在场人物</span><select value={factionLeader} onChange={(event) => setFactionLeader(event.target.value)} className="min-h-9 w-full rounded border border-[#8c693b]/30 bg-[#fffdf4] px-2 text-xs text-[#4b3727] outline-none focus:border-[#9b673d]"> <option value="全部">全部势力</option>{factions.map((faction) => <option key={faction} value={faction}>{faction === '未记录' ? '未记录势力' : faction}</option>)}</select></label> : <label className="mt-2 block"><span className="sr-only">按五维排序在场人物</span><select value={sortKey} onChange={(event) => setSortKey(event.target.value as PeopleSortKey)} className="min-h-9 w-full rounded border border-[#8c693b]/30 bg-[#fffdf4] px-2 text-xs text-[#4b3727] outline-none focus:border-[#9b673d]">{(['统率', '武力', '智力', '政治', '魅力'] as const).map((key) => <option key={key} value={key}>{key}由高至低</option>)}</select></label>}</div>}
              {activePeople.length ? <div className="space-y-2">{activePeople.map((person) => <PersonRosterButton key={person.id} person={person} selected={selected?.id === person.id} onSelect={() => setSelectedId(person.id)} />)}</div> : <p className="px-1 pb-1 text-xs text-[#9a7650]">暂无符合条件的人物</p>}
            </PeopleRosterGroup>

            <PeopleRosterGroup title="离场人物" count={offScenePeople.length} open={openGroups.offScene} onToggle={() => setOpenGroups((groups) => ({ ...groups, offScene: !groups.offScene }))}>
              {offScenePeople.length ? <div className="space-y-2">{offScenePeople.map((person) => <PersonRosterButton key={person.id} person={person} selected={selected?.id === person.id} onSelect={() => setSelectedId(person.id)} />)}</div> : <p className="px-1 pb-1 text-xs text-[#9a7650]">暂无离场人物</p>}
            </PeopleRosterGroup>
          </div>
        </aside>

        <div className="min-h-0 overflow-y-auto p-4 sm:p-6" aria-live="polite">
          {selected ? <PersonDetail person={selected} year={state.基础信息.年份} /> : <div className="grid min-h-56 place-items-center text-center text-[#8e7253]"><div><UserRound className="mx-auto size-10 text-[#b68a56]/75" /><p className="mt-4 font-['STKaiti','KaiTi',serif] text-xl">未找到人物</p><p className="mt-1 text-sm">调整搜索条件或筛选项后再试。</p></div></div>}
        </div>
      </div>
    </div>
  );
}

function PeopleRosterGroup({ title, count, open, onToggle, action, children }: { title: string; count: number; open: boolean; onToggle: () => void; action?: ReactNode; children: ReactNode }) {
  return <section className="overflow-hidden rounded-md border border-[#8c693b]/20 bg-[#fff9e9]/45"><div className="flex min-h-11 items-center border-b border-[#8c693b]/15 bg-[#ecdfc2]/45"><button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 text-left font-['STKaiti','KaiTi',serif] text-base font-semibold text-[#604027] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b98842]"><span>{title}</span><small className="font-sans text-xs font-medium text-[#a08461]">{count}</small><ChevronDown className={`ml-auto size-4 text-[#8a6a4b] transition-transform ${open ? 'rotate-180' : ''}`} /></button>{action && <span className="mr-2 shrink-0">{action}</span>}</div>{open && <div className="p-2.5">{children}</div>}</section>;
}

function PersonRosterButton({ person, selected, onSelect }: { person: PersonViewModel; selected: boolean; onSelect: () => void }) {
  return <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={`查看${person.name}`} title={person.name} className={`flex min-h-14 w-full items-center gap-2.5 overflow-hidden rounded-md border p-1.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b98842] ${selected ? 'border-[#9b673d] bg-[#ead19a] shadow-[0_0_0_2px_rgba(255,246,218,0.75),0_3px_8px_rgba(92,52,22,0.2)]' : 'border-[#8c693b]/28 bg-[#fffaf0]/65 hover:-translate-y-0.5 hover:border-[#9b673d]/70 hover:bg-[#f5e5bd]'}`}><span className="size-10 shrink-0"><PersonAvatar name={person.name} compact /></span><span className="min-w-0 flex-1"><b className="block truncate font-['STKaiti','KaiTi',serif] text-base font-semibold text-[#533321]">{person.name}</b><small className="mt-0.5 inline-flex max-w-full truncate rounded-full border border-[#9c754a]/25 bg-[#e9d5aa]/65 px-1.5 py-0.5 text-[10px] text-[#806044]">{person.factionLeader}</small></span></button>;
}

function PersonDetail({ person, year }: { person: PersonViewModel; year: number }) {
  const asset = getCharacterAsset(person.name);
  const archive = useCharacterArchive(person.name);
  const birthYear = archive?.出生;
  const age = birthYear && birthYear > 0 ? Math.max(0, year - birthYear) : undefined;
  const stateTraits = person.ability.traits.filter((trait) => trait.name.trim());
  const stateTactics = person.ability.tactics.filter((tactic) => tactic.name.trim());
  const traits = stateTraits.length ? stateTraits : (archive?.个性 ?? []).filter((trait) => trait.名称.trim()).map((trait) => ({ name: trait.名称, color: normalizeTraitColor(trait.颜色), description: trait.效果描述 }));
  const tactics = stateTactics.length ? stateTactics : (archive?.战法 ?? []).filter((tactic) => tactic.名称.trim()).map((tactic) => ({ name: tactic.名称, type: tactic.类型, description: tactic.效果描述 }));
  const formations = Object.keys(person.ability.formations).length ? person.ability.formations : archive?.阵型 ?? {};
  const policy = person.ability.policy.name ? person.ability.policy : archive?.政策 ? { name: archive.政策.名, level: archive.政策.Lv } : undefined;

  return <div className="space-y-5">
    <article className="grid gap-5 rounded-lg border border-[#8c693b]/25 bg-[#fffaf0]/70 p-4 shadow-[0_8px_22px_rgba(64,43,18,0.07)] sm:grid-cols-[7rem_minmax(0,1fr)] sm:p-5"><div className="profile-portrait-frame aspect-[3/4] w-28 self-start overflow-hidden bg-[#d6bb86]"><img src={asset.portraitUrl} alt={`${person.name}立绘`} className="h-full w-full object-contain object-bottom" style={{ objectPosition: asset.portraitPosition }} /></div><div className="min-w-0"><p className="text-[10px] tracking-[0.2em] text-[#9a7650]">{person.presence === 'onScene' ? 'ON SCENE' : 'OFF SCENE'}</p><div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1"><h2 className="font-['STKaiti','KaiTi',serif] text-3xl font-semibold text-[#4a2f20]">{person.name}</h2><span className="font-['STKaiti','KaiTi',serif] text-base text-[#866045]">{birthYear ? `生于 ${birthYear} 年 · ${age} 岁` : '生年未载'}</span></div><div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-[#6b5138]"><span className="inline-flex items-center gap-1.5"><Shield className="size-3.5 text-[#9a6238]" />{person.factionLeader}</span><span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5 text-[#9a6238]" />{person.location}</span></div><p className="mt-3 text-sm leading-6 text-[#806247]">{person.role} · {person.assessment}</p></div></article>

    <nav className="grid grid-cols-3 rounded-md border border-[#8c693b]/20 bg-[#f0dfbc]/45 p-1" aria-label="人物详情分类"><span aria-current="page" className="rounded px-2 py-2 text-center font-['STKaiti','KaiTi',serif] text-sm font-semibold text-[#fff6df] bg-[#824b35] shadow-sm">基本信息</span><span aria-disabled="true" className="rounded px-2 py-2 text-center font-['STKaiti','KaiTi',serif] text-sm text-[#987958]">人物状态</span><span aria-disabled="true" className="rounded px-2 py-2 text-center font-['STKaiti','KaiTi',serif] text-sm text-[#987958]">身份关系</span></nav>

    <section aria-labelledby="person-basic-info" className="space-y-4"><div className="flex items-baseline justify-between border-b border-[#8c693b]/20 pb-2"><h3 id="person-basic-info" className="font-['STKaiti','KaiTi',serif] text-xl font-semibold text-[#553521]">基本信息</h3><span className="text-[10px] tracking-[0.16em] text-[#9a7650]">OFFICER PROFILE</span></div><AbilityRadar stats={person.stats} /><div className="grid gap-4 xl:grid-cols-2"><InfoCard title="个性" kicker="TRAITS"><div className="flex flex-wrap gap-2">{traits.length ? traits.map((trait, index) => <TraitBadge key={`${trait.name || 'trait'}-${trait.color}-${index}`} trait={trait} />) : <EmptyAbility label="未载入个性" />}</div></InfoCard><InfoCard title="政策" kicker="POLICY">{policy ? <div className="rounded-md border border-[#8a6b45]/25 bg-[#f2e2bc]/55 p-3"><div className="flex items-center justify-between gap-3"><b className="font-['STKaiti','KaiTi',serif] text-lg text-[#593823]">{policy.name}</b><span className="rounded-full bg-[#784a30] px-2 py-0.5 text-xs font-medium text-[#fff4d8]">Lv.{policy.level}</span></div><p className="mt-2 text-xs leading-5 text-[#87694b]">{person.ability.ideology}主义 · 固定政策效果由策略层结算</p></div> : <EmptyAbility label="未载入政策" />}</InfoCard></div><div className="grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(13rem,0.75fr)]"><InfoCard title="战法" kicker="TACTICS"><div className="grid gap-2">{tactics.length ? tactics.map((tactic, index) => <article key={`${tactic.name || 'tactic'}-${tactic.type}-${index}`} className="rounded-md border border-[#8a6b45]/18 bg-[#fffbef]/70 px-3 py-2.5"><div className="flex items-baseline gap-2"><b className="font-['STKaiti','KaiTi',serif] text-base text-[#593823]">{tactic.name}</b><span className="text-xs text-[#9b603d]">{tactic.type}</span></div>{tactic.description && <p className="mt-1 text-xs leading-5 text-[#806347]">{tactic.description}</p>}</article>) : <EmptyAbility label="未载入战法" />}</div></InfoCard><InfoCard title="阵型" kicker="FORMATIONS"><div className="grid grid-cols-2 gap-2">{Object.entries(formations).length ? Object.entries(formations).map(([name, grade]) => <div key={name} className="rounded-md border border-[#8a6b45]/18 bg-[#f2e2bc]/55 px-2.5 py-2"><span className="block font-['STKaiti','KaiTi',serif] text-base text-[#593823]">{name}</span><b className={`mt-1 block text-xs ${grade === 'A' ? 'text-[#9e4534]' : grade === 'B' ? 'text-[#3f6d92]' : 'text-[#8a7255]'}`}>适性 {grade}</b></div>) : <EmptyAbility label="未载入阵型" />}</div></InfoCard></div></section>
  </div>;
}

function useCharacterArchive(name: string) {
  const [archive, setArchive] = useState<CharacterArchive>();
  useEffect(() => {
    let cancelled = false;
    setArchive(undefined);
    void import('@/content/characterArchive').then(({ getCharacter }) => { if (!cancelled) setArchive(getCharacter(name)); }).catch(() => { if (!cancelled) setArchive(undefined); });
    return () => { cancelled = true; };
  }, [name]);
  return archive;
}

function normalizeTraitColor(color: string): '金' | '蓝' | '红' {
  return color === '金' || color === '红' ? color : '蓝';
}

function AbilityRadar({ stats }: { stats: PersonViewModel['stats'] }) {
  const dimensions = ['统率', '武力', '智力', '政治', '魅力'] as const;
  const points = dimensions.map((key, index) => {
    const angle = -Math.PI / 2 + index * (Math.PI * 2 / dimensions.length);
    const radius = 39 * (stats[key] / 100);
    return `${50 + Math.cos(angle) * radius},${50 + Math.sin(angle) * radius}`;
  }).join(' ');
  return <article className="rounded-lg border border-[#8c693b]/22 bg-[radial-gradient(circle_at_50%_32%,rgba(255,250,233,0.95),rgba(233,210,165,0.55))] p-4 shadow-[inset_0_1px_rgba(255,255,255,0.8)]"><div className="flex items-center justify-between"><div><p className="text-[10px] tracking-[0.18em] text-[#9a7650]">FIVE DIMENSIONS</p><h4 className="mt-1 font-['STKaiti','KaiTi',serif] text-lg font-semibold text-[#583822]">五维</h4></div><span className="text-xs text-[#87694b]">总计 {Object.values(stats).reduce((sum, value) => sum + value, 0)}</span></div><div className="mt-3 grid items-center gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]"><svg viewBox="0 0 100 100" className="mx-auto w-36 drop-shadow-sm" role="img" aria-label="五维雷达图"><polygon points="50,8 89.9,37.1 74.7,84.9 25.3,84.9 10.1,37.1" fill="rgba(151,101,48,0.05)" stroke="rgba(118,76,36,0.36)" strokeWidth="1" />{dimensions.map((key, index) => { const angle = -Math.PI / 2 + index * (Math.PI * 2 / dimensions.length); return <line key={key} x1="50" y1="50" x2={50 + Math.cos(angle) * 42} y2={50 + Math.sin(angle) * 42} stroke="rgba(118,76,36,0.24)" strokeWidth="0.8" />; })}<polygon points={points} fill="rgba(151,70,47,0.25)" stroke="#974f36" strokeWidth="1.4" />{dimensions.map((key, index) => { const angle = -Math.PI / 2 + index * (Math.PI * 2 / dimensions.length); return <text key={key} x={50 + Math.cos(angle) * 48} y={52 + Math.sin(angle) * 48} textAnchor="middle" className="fill-[#6f4a2f] text-[8px]">{key}</text>; })}</svg><div className="grid grid-cols-5 gap-1.5">{dimensions.map((key) => <div key={key} className="rounded-md border border-[#8c693b]/15 bg-[#fff8e8]/70 px-1 py-2 text-center"><span className="block text-[10px] text-[#967958]">{key}</span><b className="mt-1 block font-serif text-lg text-[#563522]">{stats[key]}</b></div>)}</div></div></article>;
}

function InfoCard({ title, kicker, children }: { title: string; kicker: string; children: ReactNode }) {
  return <article className="rounded-lg border border-[#8c693b]/22 bg-[#fffaf0]/60 p-4 shadow-[0_6px_14px_rgba(74,46,20,0.05)]"><div className="mb-3 flex items-baseline justify-between border-b border-[#8c693b]/15 pb-2"><h4 className="font-['STKaiti','KaiTi',serif] text-lg font-semibold text-[#583822]">{title}</h4><span className="text-[9px] tracking-[0.16em] text-[#9a7650]">{kicker}</span></div>{children}</article>;
}

function TraitBadge({ trait }: { trait: { name: string; color: '金' | '蓝' | '红'; description: string } }) {
  const palette = trait.color === '金' ? 'border-[#bc9039]/45 bg-[#f3df9e]/50 text-[#80551e]' : trait.color === '蓝' ? 'border-[#517da0]/40 bg-[#d3e2e8]/60 text-[#315c7a]' : 'border-[#a74f42]/40 bg-[#efd5ca]/65 text-[#87382d]';
  return <span title={trait.description || trait.name} className={`inline-flex min-h-8 items-center rounded-full border px-2.5 text-sm font-medium ${palette}`}><i className="mr-1.5 size-1.5 rounded-full bg-current opacity-70" />{trait.name}</span>;
}

function EmptyAbility({ label }: { label: string }) {
  return <p className="rounded-md border border-dashed border-[#9b7c57]/28 bg-[#f4e8cc]/35 px-3 py-3 text-center text-xs text-[#9a7650]">{label}</p>;
}

function PersonAvatar({ name, compact = false }: { name: string; compact?: boolean }) {
  const asset = getCharacterAsset(name);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [asset.portraitUrl]);
  return <span className={`grid shrink-0 place-items-center overflow-hidden border border-[#9c7847]/30 bg-[#ead3a0] font-['STKaiti','KaiTi',serif] text-lg text-[#71462d] ${compact ? 'h-full w-full rounded-[0.25rem]' : 'size-11 rounded-full'}`}>{failed ? name.slice(0, 1) : <img src={asset.avatarUrl} alt="" onError={() => setFailed(true)} className="h-full w-full object-cover" style={{ objectPosition: asset.avatarPosition }} />}</span>;
}

function PlayerTrace({ content }: { content: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] rounded-lg border border-[#a47643]/35 bg-[#f0e2c0] px-4 py-3 text-[#4a3829]">
        <p className="mb-1 text-[10px] tracking-[0.2em] text-[#987957]">你</p>
        <p className="whitespace-pre-wrap text-sm leading-7">{content}</p>
      </div>
    </div>
  );
}

function ChronicleEntry({ message }: { message: ChatMessage }) {
  const blocks: NarrativeBlock[] = useMemo(() => parseNarrativeSegments(message.content).map((segment, index) => (
    segment.type === 'dialogue'
      ? { id: `d${index}`, kind: 'dialogue' as const, content: segment.text, speaker: { name: segment.speaker, avatarUrl: avatarUrl(segment.speaker) } }
      : { id: `n${index}`, kind: 'narration' as const, content: segment.text }
  )), [message.content]);

  return (
    <article className={message.error ? 'text-[#9b2f28]' : undefined}>
      <div className="space-y-4">
        {blocks.map((block) => <NarrativeBlockView key={block.id} block={block} />)}
        {message.streaming && <span className="inline-block h-5 w-[2px] animate-pulse bg-[#b68a56] align-middle" aria-label="生成中" />}
      </div>
      {message.error && <p className="mt-2 text-xs text-[#9b2f28]/80">生成中断，可重新输入继续。</p>}
    </article>
  );
}

function ProfilePortrait({ name, source, position }: { name: string; source: string; position: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [name, source]);
  return <div className="profile-portrait-frame relative mx-auto aspect-[3/4] w-full max-w-[15rem] overflow-hidden bg-[#c9ad76]">{failed ? <span className="grid h-full w-full place-items-center font-['STKaiti','KaiTi',serif] text-7xl text-[#5c3925]/70">{name.slice(0, 1)}</span> : <img src={source} alt={`${name}立绘`} draggable={false} onError={() => setFailed(true)} className="h-full w-full object-contain object-bottom" style={{ objectPosition: position }} />}</div>;
}

function NarrativeBlockView({ block }: { block: NarrativeBlock }) {
  if (block.kind === 'narration') return <p className="font-['STKaiti','KaiTi',serif] text-[1.05rem] leading-8 text-[#4a3829]">{block.content}</p>;
  return <article className="flex items-start gap-3" aria-label={`${block.speaker.name}的对白`}><div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full border border-[#9c7847]/30 bg-[#ead3a0] text-sm text-[#71462d]">{block.speaker.avatarUrl ? <img src={block.speaker.avatarUrl} alt="" className="h-full w-full object-cover" /> : block.speaker.name.slice(0, 1)}</div><div className="min-w-0 rounded-[0.8rem] border border-[#9c7847]/25 bg-[#fffaf0] px-4 py-3 shadow-sm"><p className="mb-1 text-xs text-[#987957]">{block.speaker.name}</p><p className="font-['STKaiti','KaiTi',serif] text-[1.05rem] leading-8 text-[#4a3829]">{block.content}</p></div></article>;
}
