import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpenText,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Coins,
  Eye,
  Hammer,
  Landmark,
  LayoutDashboard,
  ListChecks,
  Map as MapIcon,
  MapPin,
  ScrollText,
  Send,
  Settings,
  Shield,
  Square,
  Swords,
  Play,
  Undo2,
  Users,
  Handshake,
  Wheat,
  X,
  type LucideIcon,
} from 'lucide-react';

import { Button } from '@/ui/components/primitives/Button';
import { DEV_ACTIONS, type DevActionId } from '@/engine/devActions';
import {
  getArmyReadiness,
  getMilitaryActionAvailability,
  MILITARY_ACTIONS,
  type MilitaryActionId,
} from '@/engine/militaryActions';
import type { ArmyManagementAction } from '@/engine/armyManagement';
import { DIPLOMACY_ACTIONS, type DiplomacyActionId } from '@/engine/diplomacyActions';
import type { MissionActionId } from '@/engine/missionActions';
import type { GameState } from '@/engine/state/schema';
import type { UseGameResult } from '@/ui/hooks/useGame';
import { getCharacterAsset } from '@/content/portrait';
import { assetUrl } from '@/lib/assetUrl';

type GameScreenProps = {
  game: UseGameResult;
  onBack: () => void;
  onSettings: () => void;
};

type ModuleId = 'overview' | 'chronicle' | 'domain' | 'military' | 'people' | 'diplomacy' | 'missions' | 'records' | 'map';

const MODULES: Array<{ id: ModuleId; label: string; shortLabel: string; icon: LucideIcon; locked?: boolean }> = [
  { id: 'overview', label: '军府总览', shortLabel: '总览', icon: LayoutDashboard },
  { id: 'chronicle', label: '叙事推演', shortLabel: '叙事', icon: ScrollText },
  { id: 'domain', label: '领地内政', shortLabel: '领地', icon: Landmark },
  { id: 'military', label: '军务整备', shortLabel: '军务', icon: Swords },
  { id: 'people', label: '人物名录', shortLabel: '人物', icon: Users },
  { id: 'diplomacy', label: '势力外交', shortLabel: '外交', icon: Handshake },
  { id: 'missions', label: '战略任务', shortLabel: '任务', icon: ListChecks },
  { id: 'records', label: '大事纪要', shortLabel: '纪事', icon: BookOpenText },
  { id: 'map', label: '天下沙盘', shortLabel: '未开放', icon: MapIcon, locked: true },
];

const ACTION_ICONS: Record<DevActionId, LucideIcon> = {
  inspect: Eye,
  develop: Hammer,
  conscript: Users,
  train: Shield,
};

const MILITARY_ACTION_ICONS: Record<MilitaryActionId, LucideIcon> = {
  reorganize: CircleDot,
  resupply: Wheat,
  drill: Shield,
  prepare: Swords,
};

const formatNumber = (value: number) => value.toLocaleString('zh-CN');
const formatPeriod = (date: number) => date >= 21 ? '下旬' : date >= 11 ? '中旬' : '上旬';

export default function GameScreen({ game, onBack, onSettings }: GameScreenProps) {
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
  const [input, setInput] = useState('');
  const [selectedCity, setSelectedCity] = useState(game.state.主角.所在地域);
  const [actionFeedback, setActionFeedback] = useState('');
  const messageEndRef = useRef<HTMLDivElement>(null);
  const { state } = game;
  const module = MODULES.find((item) => item.id === activeModule) ?? MODULES[0];

  useEffect(() => {
    if (activeModule === 'chronicle') {
      messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [activeModule, game.messages]);

  useEffect(() => {
    if (!state.属地[selectedCity]) setSelectedCity(state.主角.所在地域);
  }, [selectedCity, state.主角.所在地域, state.属地]);

  const runAction = async (actionId: DevActionId, cityName = state.主角.所在地域) => {
    setActionFeedback(await game.applyDevAction(actionId, cityName));
  };

  const runMissionAction = async (taskId: string, action: MissionActionId) => {
    setActionFeedback(await game.applyMissionAction(taskId, action));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = input.trim();
    if (!text || game.isGenerating || game.blockingError) return;
    setInput('');
    await game.send(text);
  };

  return (
    <div className="game-runtime relative h-dvh min-h-[36rem] overflow-hidden bg-san14-ink text-san14-text">
      <img src={assetUrl('main-bg.png')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-[0.12]" draggable={false} />
      <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(13,9,7,0.96),rgba(22,16,12,0.88)_55%,rgba(13,9,7,0.97))]" />

      <div className="relative z-10 flex h-full min-h-0 flex-col">
        <GameHeader state={state} moduleLabel={module.label} onBack={onBack} onSettings={onSettings} onEndTurn={game.endTurn} endTurnDisabled={Boolean(game.blockingError) || game.isGenerating} />

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <GameNavigation
            active={activeModule}
            onChange={(id) => {
              setActiveModule(id);
              setActionFeedback('');
            }}
          />

          <main className="flex min-h-0 min-w-0 flex-1" aria-label={module.label}>
            <div className="min-h-0 min-w-0 flex-1">
              {activeModule === 'overview' && (
                <OverviewPanel state={state} feedback={actionFeedback} onAction={runAction} onOpen={setActiveModule} />
              )}
              {activeModule === 'chronicle' && (
                <ChroniclePanel
                  game={game}
                  input={input}
                  onInput={setInput}
                  onSubmit={submit}
                  onSettings={onSettings}
                  messageEndRef={messageEndRef}
                />
              )}
              {activeModule === 'domain' && (
                <DomainPanel
                  state={state}
                  selectedCity={selectedCity}
                  feedback={actionFeedback}
                  onSelectCity={(name) => { setSelectedCity(name); setActionFeedback(''); }}
                  onAction={runAction}
                />
              )}
              {activeModule === 'military' && (
                <MilitaryPanel
                  state={state}
                  feedback={actionFeedback}
                  busy={game.isGenerating}
                  onAction={(actionId) => game.applyMilitaryAction(actionId).then(setActionFeedback)}
                  onManage={(action) => game.applyArmyManagement(action).then(setActionFeedback)}
                />
              )}
              {activeModule === 'people' && <PeoplePanel state={state} />}
              {activeModule === 'diplomacy' && <DiplomacyPanel state={state} feedback={actionFeedback} busy={game.isGenerating} onAction={(target, actionId) => game.applyDiplomacyAction(target, actionId).then(setActionFeedback)} />}
              {activeModule === 'missions' && (
                <MissionsPanel state={state} feedback={actionFeedback} busy={game.isGenerating} onAction={runMissionAction} />
              )}
              {activeModule === 'records' && <RecordsPanel state={state} />}
              {activeModule === 'map' && <FeatureLockedPanel />}
            </div>

            {activeModule !== 'map' && (
              <ContextRail state={state} game={game} onOpenChronicle={() => setActiveModule('chronicle')} />
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

function GameHeader({
  state,
  moduleLabel,
  onBack,
  onSettings,
  onEndTurn,
  endTurnDisabled,
}: {
  state: GameState;
  moduleLabel: string;
  onBack: () => void;
  onSettings: () => void;
  onEndTurn: () => Promise<void>;
  endTurnDisabled: boolean;
}) {
  const headquarters = state.军事.兵马.本部;
  return (
    <header className="flex min-h-[4.5rem] shrink-0 items-center border-b border-san14-gold-dim/55 bg-[rgba(18,13,10,0.94)] px-3 sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid size-10 shrink-0 place-items-center border border-san14-gold/60 bg-san14-accent text-lg font-bold text-[#f4e6bd] shadow-plaque">
          汉
        </div>
        <div className="min-w-0">
          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="truncate text-base font-semibold text-san14-gold-bright sm:text-lg">{state.势力.阵营名}</h1>
            <span className="hidden text-xs text-san14-text-dim sm:inline">{moduleLabel}</span>
          </div>
          <p className="truncate text-xs text-san14-text-dim">
            {state.基础信息.年份}年 {state.基础信息.月份}月{formatPeriod(state.基础信息.日期)} · {state.主角.所在地域}
          </p>
        </div>
      </div>

      <div className="ml-auto hidden h-9 items-center divide-x divide-san14-gold-dim/35 text-xs lg:flex">
        <HeaderStat icon={Coins} label="金" value={formatNumber(state.经济.储备_金)} />
        <HeaderStat icon={Wheat} label="石" value={formatNumber(state.经济.储备_石)} />
        <HeaderStat icon={Swords} label="本部" value={formatNumber(headquarters?.数量 ?? 0)} />
      </div>

      <div className="ml-2 flex shrink-0 items-center gap-1 sm:ml-4">
        <Button type="button" variant="ghost" size="icon-lg" disabled={endTurnDisabled} onClick={onEndTurn} aria-label="结束本旬" title="结束本旬" className="text-san14-gold-deep hover:bg-san14-gold/10 hover:text-san14-gold-bright xl:hidden">
          <CalendarClock />
        </Button>
        <Button type="button" variant="ghost" size="icon-lg" onClick={onSettings} aria-label="打开系统设置" title="系统设置" className="text-san14-text-dim hover:bg-san14-gold/10 hover:text-san14-gold-bright">
          <Settings />
        </Button>
        <Button type="button" variant="ghost" size="icon-lg" onClick={onBack} aria-label="返回主菜单" title="返回主菜单" className="text-san14-text-dim hover:bg-san14-accent/20 hover:text-white">
          <ArrowLeft />
        </Button>
      </div>
    </header>
  );
}

function HeaderStat({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex min-w-28 items-center gap-2 px-4">
      <Icon className="size-4 text-san14-gold" />
      <span className="text-san14-text-dim">{label}</span>
      <strong className="ml-auto font-medium text-san14-text">{value}</strong>
    </div>
  );
}

function GameNavigation({ active, onChange }: { active: ModuleId; onChange: (id: ModuleId) => void }) {
  return (
    <nav className="relative shrink-0 border-b border-san14-gold-dim/45 bg-[rgba(20,15,11,0.96)] after:pointer-events-none after:absolute after:bottom-0 after:right-0 after:top-0 after:w-8 after:bg-gradient-to-l after:from-[#140f0b] after:to-transparent md:w-[5.25rem] md:border-b-0 md:border-r md:after:hidden" aria-label="游戏模块">
      <div className="flex overflow-x-auto p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:h-full md:flex-col md:overflow-y-auto md:px-2 md:py-3">
        {MODULES.map(({ id, shortLabel, label, icon: Icon, locked }) => {
          const selected = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => { if (!locked) onChange(id); }}
              disabled={locked}
              aria-current={selected ? 'page' : undefined}
              aria-label={locked ? `${label}暂未开放` : label}
              title={locked ? `${label}正在重构，暂未开放` : label}
              className={`group relative flex min-h-12 min-w-[4.5rem] shrink-0 flex-col items-center justify-center gap-1 border border-transparent px-2 py-2 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold md:min-h-[4.5rem] md:min-w-0 ${locked ? 'cursor-not-allowed opacity-45 grayscale' : selected ? 'border-san14-gold-dim/70 bg-san14-gold/10 text-san14-gold-bright' : 'text-san14-text-dim hover:bg-white/5 hover:text-san14-text'}`}
            >
              {selected && <span className="absolute bottom-0 left-2 right-2 h-px bg-san14-gold md:bottom-2 md:left-0 md:right-auto md:top-2 md:h-auto md:w-px" />}
              <Icon className="size-[1.15rem]" />
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function FeatureLockedPanel() {
  return <div className="grid h-full place-items-center p-6 text-center"><div className="max-w-md border border-san14-gold-dim/45 bg-[rgba(31,23,17,0.78)] px-8 py-10"><MapIcon className="mx-auto size-9 text-san14-gold-deep" /><h2 className="mt-4 text-xl font-semibold text-san14-gold-bright">天下沙盘暂未开放</h2><p className="mt-3 text-sm leading-6 text-san14-text-dim">地图正在按新的 3D 网格方案重构。本版本保留城池、势力与回合数据，暂不开放沙盘交互入口。</p></div></div>;
}

function OverviewPanel({
  state,
  feedback,
  onAction,
  onOpen,
}: {
  state: GameState;
  feedback: string;
  onAction: (id: DevActionId, city?: string) => void | Promise<void>;
  onOpen: (id: ModuleId) => void;
}) {
  const cities = Object.entries(state.属地);
  const armies = Object.values(state.军事.兵马);
  const totalTroops = armies.reduce((sum, army) => sum + (army.数量 ?? 0), 0);
  const events = Object.entries(state.事件).slice(-4).reverse();

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        <PanelHeading eyebrow="GRAND COMMAND" title="军府总览" description={state.基础信息.当前危机} />

        <section className="mt-6 grid grid-cols-2 border border-san14-gold-dim/45 bg-[rgba(31,23,17,0.72)] sm:grid-cols-4" aria-label="核心态势">
          <Metric label="治下城池" value={String(cities.length)} suffix="座" />
          <Metric label="可用兵力" value={formatNumber(totalTroops)} suffix="人" />
          <Metric label="军府储金" value={formatNumber(state.经济.储备_金)} suffix="金" />
          <Metric label="粮秣储备" value={formatNumber(state.经济.储备_石)} suffix="石" />
        </section>

        <div className="mt-7 grid gap-7 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]">
          <section aria-labelledby="orders-heading">
            <SectionTitle id="orders-heading" title="当月军令" action="查看领地" onAction={() => onOpen('domain')} />
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {DEV_ACTIONS.map((action) => {
                const Icon = ACTION_ICONS[action.id];
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => onAction(action.id)}
                    className="group flex min-h-[5.25rem] items-center gap-4 border border-san14-gold-dim/45 bg-[rgba(42,32,24,0.7)] px-4 text-left transition-colors hover:border-san14-gold/70 hover:bg-san14-panel3/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold"
                  >
                    <span className="grid size-10 shrink-0 place-items-center border border-san14-gold-dim bg-san14-ink2 text-san14-gold group-hover:text-san14-gold-bright"><Icon className="size-5" /></span>
                    <span className="min-w-0">
                      <strong className="block text-sm font-medium text-san14-text">{action.名称} · {state.主角.所在地域}</strong>
                      <span className="mt-1 block text-xs leading-5 text-san14-text-dim">{action.描述} · {action.消耗}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {feedback && <p role="status" className="mt-3 border-l-2 border-san14-jade bg-[#14251a] px-3 py-2 text-sm leading-6 text-[#b9d2be]">{feedback}</p>}
          </section>

          <section aria-labelledby="territory-heading">
            <SectionTitle id="territory-heading" title="领地态势" action="全部" onAction={() => onOpen('domain')} />
            <div className="mt-3 divide-y divide-san14-gold-dim/30 border-y border-san14-gold-dim/35">
              {cities.slice(0, 5).map(([name, city]) => (
                <button key={name} type="button" onClick={() => onOpen('domain')} className="flex min-h-14 w-full items-center gap-3 px-1 text-left transition-colors hover:bg-white/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold">
                  <span className={`size-2 shrink-0 ${name === state.主角.所在地域 ? 'bg-san14-jade' : 'bg-san14-gold-deep'}`} />
                  <span className="min-w-0 flex-1">
                    <strong className="block text-sm font-medium text-san14-text">{name}</strong>
                    <span className="text-xs text-san14-text-dim">商业 {formatNumber(city.商业值)} · 开发 {Math.round(city.开发率 * 100)}%</span>
                  </span>
                  <ChevronRight className="size-4 text-san14-text-faint" />
                </button>
              ))}
            </div>
          </section>
        </div>

        <section className="mt-8" aria-labelledby="events-heading">
          <SectionTitle id="events-heading" title="近月纪事" action="打开纪事" onAction={() => onOpen('records')} />
          {events.length > 0 ? (
            <div className="mt-3 grid gap-px bg-san14-gold-dim/30 sm:grid-cols-2">
              {events.map(([key, event]) => (
                <article key={key} className="min-h-24 bg-san14-ink2/95 px-4 py-3">
                  <p className="text-xs text-san14-gold-deep">{event.时间 || '时间未载'} · {event.地点 || state.主角.所在地域}</p>
                  <p className="mt-2 text-sm leading-6 text-san14-text">{event.摘要 || event.影响 || '此事尚待记述。'}</p>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState icon={BookOpenText} title="纪事尚空" body="下达内政军令或完成一次叙事回合后，大事将记录于此。" />
          )}
        </section>
      </div>
    </div>
  );
}

function ChroniclePanel({
  game,
  input,
  onInput,
  onSubmit,
  onSettings,
  messageEndRef,
}: {
  game: UseGameResult;
  input: string;
  onInput: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  onSettings: () => void;
  messageEndRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <section className="flex h-full min-h-0 flex-col bg-[rgba(14,10,8,0.72)]" aria-labelledby="chronicle-title">
      <div className="shrink-0 border-b border-san14-gold-dim/35 px-4 py-3 sm:px-6">
        <h2 id="chronicle-title" className="text-lg font-semibold text-san14-gold-bright">叙事推演</h2>
        <p className="text-xs text-san14-text-dim">以自然语言下令，叙事结果将进入回合与状态链。</p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto max-w-3xl space-y-5">
          {game.messages.map((message, index) => (
            <article key={`${message.role}-${index}`} className={message.role === 'user' ? 'ml-auto max-w-[88%] border-r-2 border-san14-gold bg-san14-panel3/80 px-4 py-3' : 'border-l-2 border-san14-gold-dim bg-[rgba(34,25,18,0.34)] px-5 py-4'}>
              <p className="mb-1 text-xs font-semibold text-san14-text-dim">{message.role === 'user' ? game.state.主角.姓名 : '史官'}</p>
              <div className="whitespace-pre-wrap text-[0.95rem] leading-7 text-[#e4d5b9]">{message.content || (message.streaming ? '……' : '')}</div>
            </article>
          ))}
          <div ref={messageEndRef} />
        </div>
      </div>

      <div className="shrink-0 border-t border-san14-gold-dim/40 bg-[rgba(20,14,10,0.96)] p-3 sm:p-4">
        {(game.error || game.blockingError || game.noConfig) && (
          <div role="status" className="mx-auto mb-3 flex max-w-3xl items-center justify-between gap-3 border-l-2 border-san14-accent bg-[#301814] px-3 py-2 text-sm text-[#f0c9bb]">
            <span>{game.blockingError || game.error || '尚未配置模型，本地内政与回合功能仍可使用。'}</span>
            <Button type="button" variant="ghost" onClick={game.blockingError ? game.reloadCurrentSave : onSettings} className="shrink-0 text-san14-gold-bright hover:bg-white/5">{game.blockingError ? '重新载入' : '模型配置'}</Button>
          </div>
        )}
        <form onSubmit={onSubmit} className="mx-auto flex max-w-3xl items-end gap-2">
          <label htmlFor="game-command" className="sr-only">输入行动或对白</label>
          <textarea
            id="game-command"
            value={input}
            disabled={Boolean(game.blockingError)}
            onChange={(event) => onInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            rows={2}
            placeholder="下达命令……"
            className="min-h-12 flex-1 resize-none border border-san14-gold-dim bg-san14-ink2 px-3 py-2 text-base text-[#f0dfb1] outline-none placeholder:text-san14-text-faint focus:border-san14-gold focus:ring-2 focus:ring-san14-gold/25"
          />
          <Button type={game.isGenerating ? 'button' : 'submit'} disabled={Boolean(game.blockingError)} onClick={game.isGenerating ? game.stop : undefined} size="icon-lg" aria-label={game.isGenerating ? '停止生成' : '发送命令'} title={game.isGenerating ? '停止生成' : '发送命令'} className="size-12 bg-san14-accent text-white hover:bg-san14-accent-bright">
            {game.isGenerating ? <Square /> : <Send />}
          </Button>
        </form>
      </div>
    </section>
  );
}

function DomainPanel({
  state,
  selectedCity,
  feedback,
  onSelectCity,
  onAction,
}: {
  state: GameState;
  selectedCity: string;
  feedback: string;
  onSelectCity: (name: string) => void;
  onAction: (id: DevActionId, city: string) => void | Promise<void>;
}) {
  const cities = Object.entries(state.属地);
  const city = state.属地[selectedCity] ?? cities[0]?.[1];

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        <PanelHeading eyebrow="DOMINION" title="领地内政" description={`治下 ${cities.length} 城 · 月储金 ${formatNumber(state.经济.储备_金)} · 石 ${formatNumber(state.经济.储备_石)}`} />

        <div className="mt-6 flex gap-2 overflow-x-auto border-y border-san14-gold-dim/35 py-2" role="tablist" aria-label="选择属地">
          {cities.map(([name]) => (
            <button key={name} type="button" role="tab" aria-selected={selectedCity === name} onClick={() => onSelectCity(name)} className={`min-h-10 shrink-0 border px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold ${selectedCity === name ? 'border-san14-gold bg-san14-gold/15 text-san14-gold-bright' : 'border-transparent text-san14-text-dim hover:border-san14-gold-dim hover:text-san14-text'}`}>
              {name}{name === state.主角.所在地域 ? ' · 驻地' : ''}
            </button>
          ))}
        </div>

        {city ? (
          <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <section aria-labelledby="city-status-heading">
              <SectionTitle id="city-status-heading" title={`${selectedCity}府库`} />
              <div className="mt-3 grid grid-cols-2 border border-san14-gold-dim/40 bg-san14-panel/65 sm:grid-cols-4">
                <Metric label="人口" value={formatNumber(city._人口)} />
                <Metric label="商业" value={formatNumber(city.商业值)} />
                <Metric label="开发" value={String(Math.round(city.开发率 * 100))} suffix="%" />
                <Metric label="月产" value={formatNumber(city._总产量)} />
              </div>
              <div className="mt-6 border-l-2 border-san14-gold-deep bg-[rgba(42,32,24,0.55)] px-4 py-3">
                <p className="text-xs text-san14-text-dim">当前动向</p>
                <p className="mt-1 text-sm leading-6 text-san14-text">{city.动向 || '城中秩序平稳，等待新的政令。'}</p>
              </div>
            </section>

            <section aria-labelledby="city-orders-heading">
              <SectionTitle id="city-orders-heading" title="可用指令" />
              <div className="mt-3 space-y-2">
                {DEV_ACTIONS.map((action) => {
                  const Icon = ACTION_ICONS[action.id];
                  return (
                    <button key={action.id} type="button" onClick={() => onAction(action.id, selectedCity)} className="flex min-h-14 w-full items-center gap-3 border border-san14-gold-dim/45 bg-san14-panel/75 px-3 text-left transition-colors hover:border-san14-gold hover:bg-san14-panel3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold">
                      <Icon className="size-4 shrink-0 text-san14-gold" />
                      <span className="min-w-0 flex-1"><strong className="block text-sm font-medium text-san14-text">{action.名称}</strong><span className="text-xs text-san14-text-dim">{action.消耗}</span></span>
                      <ChevronRight className="size-4 text-san14-text-faint" />
                    </button>
                  );
                })}
              </div>
              {feedback && <p role="status" className="mt-3 border-l-2 border-san14-jade bg-[#14251a] px-3 py-2 text-sm leading-6 text-[#b9d2be]">{feedback}</p>}
            </section>
          </div>
        ) : (
          <EmptyState icon={Landmark} title="尚无属地" body="取得第一座城池后，内政指令将在这里启用。" />
        )}
      </div>
    </div>
  );
}

function MilitaryPanel({
  state,
  feedback,
  busy,
  onAction,
  onManage,
}: {
  state: GameState;
  feedback: string;
  busy: boolean;
  onAction: (actionId: MilitaryActionId) => void;
  onManage: (action: ArmyManagementAction) => void;
}) {
  const armies = Object.entries(state.军事.兵马);
  const total = armies.reduce((sum, [, army]) => sum + (army.数量 ?? 0), 0);
  const stats = state.武将能力.五维;
  const headquarters = state.军事.兵马.本部;
  const readiness = headquarters ? getArmyReadiness(headquarters) : { value: 0, label: '涣散' as const };
  const [selectedArmy, setSelectedArmy] = useState('本部');
  const [draftName, setDraftName] = useState('');
  const [splitAmount, setSplitAmount] = useState('1000');
  const [commander, setCommander] = useState('');

  useEffect(() => {
    if (!state.军事.兵马[selectedArmy]) {
      setSelectedArmy('本部');
      setCommander(state.军事.兵马.本部?.主将 ?? '');
    }
  }, [selectedArmy, state.军事.兵马]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        <PanelHeading eyebrow="WAR OFFICE" title="军务整备" description={`现有 ${armies.length} 部 · 总兵力 ${formatNumber(total)} · 本部战备 ${readiness.value}`} />

        <section className="mt-6 border-y border-san14-gold-dim/45 bg-[linear-gradient(90deg,rgba(122,34,28,0.16),rgba(201,169,81,0.05),transparent)] px-4 py-4" aria-label="本部战备">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] tracking-[0.2em] text-san14-gold-deep">READINESS</p>
              <p className="mt-1 text-2xl text-san14-gold-bright">{readiness.label}<span className="ml-2 text-sm text-san14-text-dim">{readiness.value} / 100</span></p>
            </div>
            <p className="max-w-lg text-xs leading-5 text-san14-text-dim">战备由士气、训练、补给和装备共同决定。数值由本地规则结算，叙事模型只读取最终状态。</p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden bg-san14-ink"><div className="h-full bg-[linear-gradient(90deg,#7a221c,#c9a951)] transition-[width] duration-300" style={{ width: `${readiness.value}%` }} /></div>
        </section>

        <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section aria-labelledby="armies-heading">
            <SectionTitle id="armies-heading" title="部队序列" />
            {armies.length > 0 ? (
              <div className="mt-3 divide-y divide-san14-gold-dim/30 border-y border-san14-gold-dim/40">
                {armies.map(([name, army]) => (
                  <article key={name} className={`grid min-h-24 gap-3 px-2 py-4 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-center sm:gap-6 ${selectedArmy === name ? 'bg-san14-panel/45' : ''}`}>
                    <button type="button" className="min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold" onClick={() => { setSelectedArmy(name); setCommander(army.主将 === '待任命' ? '' : army.主将); }}><p className="font-medium text-san14-gold-bright">{name}</p><p className="mt-1 text-xs text-san14-text-dim">主将 {army.主将 || state.主角.姓名} · 驻 {army.驻地 || state.主角.所在地域}</p></button>
                    <ArmyDatum label="兵力" value={formatNumber(army.数量 ?? 0)} />
                    <ArmyDatum label="士气" value={army.士气 || '未整'} />
                    <ArmyDatum label="训练" value={army.训练 || '未整'} />
                    <ArmyDatum label="补给" value={army.补给状态 || '未知'} />
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState icon={Swords} title="尚未成军" body="在领地执行征兵后，部队会进入军务序列。" />
            )}
            {feedback && <p role="status" className="mt-3 border-l-2 border-san14-jade bg-[#14251a] px-3 py-2 text-sm leading-6 text-[#b9d2be]">{feedback}</p>}
          </section>

          <section aria-labelledby="commander-heading">
            <SectionTitle id="commander-heading" title="统帅能力" />
            <div className="mt-4 space-y-4">
              {Object.entries(stats).map(([label, value]) => (
                <div key={label}>
                  <div className="mb-1.5 flex items-center justify-between text-xs"><span className="text-san14-text-dim">{label}</span><strong className="text-san14-gold-bright">{value}</strong></div>
                  <div className="h-1.5 overflow-hidden bg-san14-panel3"><div className="h-full bg-[linear-gradient(90deg,#7a221c,#c9a951)]" style={{ width: `${value}%` }} /></div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="mt-8 border-t border-san14-gold-dim/40 pt-6" aria-labelledby="army-management-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div><SectionTitle id="army-management-heading" title="编制与任命" /><p className="mt-1 text-xs text-san14-text-dim">选中部队：{selectedArmy}。兵力总量只允许在部队之间转移。</p></div>
            {selectedArmy !== '本部' && <Button type="button" variant="outline" onClick={() => onManage({ type: 'disband', armyName: selectedArmy })} className="h-10 border-san14-accent/60 bg-san14-panel text-[#d99785] hover:bg-san14-accent/20">解散并归入本部</Button>}
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="border border-san14-gold-dim/35 bg-san14-ink2 p-4">
              <p className="text-sm text-san14-gold-bright">从本部分编</p><p className="mt-1 text-xs leading-5 text-san14-text-dim">费用20金，至少分出100人。</p>
              <div className="mt-3 grid grid-cols-[1fr_7rem] gap-2"><input aria-label="新部队名称" value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="例如：虎牙营" className="min-h-11 min-w-0 border border-san14-gold-dim/45 bg-san14-panel px-3 text-sm outline-none focus:border-san14-gold" /><input aria-label="分编兵力" value={splitAmount} onChange={(event) => setSplitAmount(event.target.value)} inputMode="numeric" className="min-h-11 border border-san14-gold-dim/45 bg-san14-panel px-3 text-sm outline-none focus:border-san14-gold" /></div>
              <Button type="button" disabled={busy} onClick={() => onManage({ type: 'create', sourceArmy: '本部', armyName: draftName, amount: Number(splitAmount) })} className="mt-3 h-11 w-full bg-san14-gold-deep text-san14-ink hover:bg-san14-gold">建立部队</Button>
            </div>
            <div className="border border-san14-gold-dim/35 bg-san14-ink2 p-4">
              <p className="text-sm text-san14-gold-bright">任命主将</p><p className="mt-1 text-xs leading-5 text-san14-text-dim">可任命主公或麾下部下；一将不可兼任两部。</p>
              <select aria-label="主将姓名" value={commander} onChange={(event) => setCommander(event.target.value)} className="mt-3 min-h-11 w-full border border-san14-gold-dim/45 bg-san14-panel px-3 text-sm outline-none focus:border-san14-gold">
                <option value="">选择麾下将领</option>
                <option value={state.主角.姓名}>{state.主角.姓名}（主公）</option>
                {Object.values(state.人际.部下).map((person) => {
                  const assigned = armies.find(([name, army]) => name !== selectedArmy && army.主将 === person.姓名)?.[0];
                  return <option key={person.姓名} value={person.姓名} disabled={Boolean(assigned)}>{person.姓名} · 忠诚{person.忠诚}{assigned ? ` · 已任${assigned}` : ''}</option>;
                })}
              </select>
              <Button type="button" disabled={busy || !commander} onClick={() => onManage({ type: 'appoint', armyName: selectedArmy, commander })} className="mt-3 h-11 w-full bg-san14-gold-deep text-san14-ink hover:bg-san14-gold">任命至 {selectedArmy}</Button>
            </div>
            <div className="border border-san14-gold-dim/35 bg-san14-ink2 p-4">
              <p className="text-sm text-san14-gold-bright">重命名部队</p><p className="mt-1 text-xs leading-5 text-san14-text-dim">本部是系统锚点不可改名，其余部队可更换旗号。</p>
              <input aria-label="部队新名称" value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="输入新旗号" className="mt-3 min-h-11 w-full border border-san14-gold-dim/45 bg-san14-panel px-3 text-sm outline-none focus:border-san14-gold" />
              <Button type="button" disabled={busy || selectedArmy === '本部'} onClick={() => onManage({ type: 'rename', armyName: selectedArmy, nextName: draftName })} className="mt-3 h-11 w-full border border-san14-gold-dim bg-transparent text-san14-gold-bright hover:bg-san14-panel3">改换旗号</Button>
            </div>
          </div>
        </section>

        <section className="mt-8" aria-labelledby="military-orders-heading">
          <SectionTitle id="military-orders-heading" title="战备军令" />
          <div className="mt-3 grid gap-px bg-san14-gold-dim/35 sm:grid-cols-2 xl:grid-cols-4">
            {MILITARY_ACTIONS.map((action, index) => {
              const availability = getMilitaryActionAvailability(state, action.id);
              const Icon = MILITARY_ACTION_ICONS[action.id];
              return (
                <button
                  key={action.id}
                  type="button"
                  disabled={busy || !availability.enabled}
                  onClick={() => onAction(action.id)}
                  className="group min-h-36 bg-san14-ink2 px-4 py-4 text-left transition-colors enabled:hover:bg-san14-panel3 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-san14-gold"
                >
                  <span className="flex items-center justify-between"><Icon className="size-5 text-san14-gold" /><span className="font-mono text-[10px] text-san14-text-faint">0{index + 1}</span></span>
                  <strong className="mt-4 block text-base font-medium text-san14-gold-bright">{action.名称}</strong>
                  <span className="mt-1 block text-xs leading-5 text-san14-text-dim">{action.描述}</span>
                  <span className={`mt-3 block text-xs ${availability.enabled ? 'text-san14-gold' : 'text-[#a88674]'}`}>{availability.enabled ? availability.costText : availability.reason}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function ArmyDatum({ label, value }: { label: string; value: string }) {
  return <div><p className="text-[11px] text-san14-text-dim">{label}</p><p className="mt-1 text-sm text-san14-text">{value}</p></div>;
}

function PeoplePanel({ state }: { state: GameState }) {
  const subordinates = Object.entries(state.人际.部下);
  const relations = Object.entries(state.人际.关系网);
  const stats = state.武将能力.五维;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        <PanelHeading eyebrow="ROSTER" title="人物名录" description={`${subordinates.length} 名部下 · ${relations.length} 条关系`} />

        <section className="mt-7 grid gap-6 border-y border-san14-gold-dim/40 py-6 md:grid-cols-[13rem_minmax(0,1fr)]" aria-labelledby="lord-profile-heading">
          <Portrait name={state.主角.姓名} />
          <div className="min-w-0">
            <p className="text-xs tracking-[0.18em] text-san14-gold-deep">{state.主角.身份类型} · {state.武将能力.主义}</p>
            <h2 id="lord-profile-heading" className="mt-2 text-3xl font-semibold text-san14-gold-bright">{state.主角.姓名}</h2>
            <p className="mt-1 text-sm text-san14-text-dim">{state.主角.官职} · {state.主角.年龄}岁 · 驻{state.主角.所在地域}</p>
            <div className="mt-5 grid grid-cols-5 gap-px bg-san14-gold-dim/30">
              {Object.entries(stats).map(([label, value]) => (
                <div key={label} className="bg-san14-ink2 px-2 py-3 text-center"><p className="text-xs text-san14-text-dim">{label}</p><p className="mt-1 text-lg text-san14-gold-bright">{value}</p></div>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          <RosterList title="麾下部属" entries={subordinates.map(([key, person]) => ({ key, title: person.姓名 || key, meta: `${person.官职 || '未授官'} · 忠诚 ${person.忠诚}` }))} empty="尚无部下，后续招募结果将在此归档。" />
          <RosterList title="关系网络" entries={relations.map(([key, person]) => ({ key, title: person.姓名 || key, meta: `${person.招募状态} · 好感 ${person.好感}` }))} empty="尚未建立关键关系。" />
        </div>
      </div>
    </div>
  );
}

function DiplomacyPanel({ state, feedback, busy, onAction }: {
  state: GameState;
  feedback: string;
  busy: boolean;
  onAction: (target: string, actionId: DiplomacyActionId) => void;
}) {
  const relations = Object.entries(state.势力.外交关系);
  const [selected, setSelected] = useState(relations[0]?.[0] ?? '');
  useEffect(() => {
    if (!state.势力.外交关系[selected]) setSelected(relations[0]?.[0] ?? '');
  }, [relations, selected, state.势力.外交关系]);
  const relation = state.势力.外交关系[selected];
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-7">
        <PanelHeading eyebrow="DIPLOMACY" title="势力外交" description={`${relations.length} 个已知势力 · 外交行动会写入纪事并消耗真实资源`} />
        {feedback && <p className="mt-5 border-l-2 border-san14-jade bg-[#14251a] px-4 py-3 text-sm leading-6 text-[#b9d2be]" role="status">{feedback}</p>}
        <div className="mt-7 grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <section aria-label="势力列表" className="divide-y divide-san14-gold-dim/30 border-y border-san14-gold-dim/40">
            {relations.map(([name, item]) => <button key={name} type="button" onClick={() => setSelected(name)} className={`flex min-h-16 w-full items-center justify-between gap-2 px-3 text-left transition-colors hover:bg-san14-panel3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold ${selected === name ? 'bg-san14-panel3 text-san14-gold-bright' : 'text-san14-text'}`}><span><strong className="block text-sm">{name}</strong><span className="text-xs text-san14-text-dim">{item.状态}</span></span><span className="font-mono text-xs text-san14-text-dim">{item.关系值}</span></button>)}
          </section>
          {relation ? <section aria-labelledby="diplomacy-detail-heading" className="border border-san14-gold-dim/40 bg-san14-ink2 p-5 sm:p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs tracking-[0.18em] text-san14-gold-deep">RELATION DOSSIER</p><h2 id="diplomacy-detail-heading" className="mt-2 text-3xl text-san14-gold-bright">{selected}</h2></div><span className="border border-san14-gold-dim/50 px-3 py-1 text-sm text-san14-text">{relation.状态} · {relation.关系值}</span></div><p className="mt-4 text-sm leading-6 text-san14-text-dim">最近往来：{relation.最近往来 || '尚未建立正式往来'}。盟约剩余 {relation.盟约剩余月数} 个月。</p><div className="mt-6 grid gap-px bg-san14-gold-dim/35 sm:grid-cols-2 xl:grid-cols-4">{DIPLOMACY_ACTIONS.map((action) => <button key={action.id} type="button" disabled={busy} onClick={() => onAction(selected, action.id)} className="min-h-32 bg-san14-panel px-4 py-4 text-left transition-colors enabled:hover:bg-san14-panel3 disabled:opacity-45 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold"><span className="flex items-center justify-between"><Handshake className="size-5 text-san14-gold" /><span className="text-[10px] text-san14-text-faint">{action.cost}</span></span><strong className="mt-4 block text-sm text-san14-gold-bright">{action.名称}</strong><span className="mt-1 block text-xs leading-5 text-san14-text-dim">{action.描述}</span></button>)}</div></section> : <EmptyState icon={Handshake} title="暂无外交对象" body="剧本关系数据加载后将在此显示。" />}
        </div>
      </div>
    </div>
  );
}

function RosterList({ title, entries, empty }: { title: string; entries: Array<{ key: string; title: string; meta: string }>; empty: string }) {
  return (
    <section>
      <SectionTitle title={title} />
      {entries.length > 0 ? (
        <div className="mt-3 divide-y divide-san14-gold-dim/30 border-y border-san14-gold-dim/35">
          {entries.map((entry) => <div key={entry.key} className="flex min-h-14 items-center justify-between gap-3 px-2"><strong className="text-sm font-medium text-san14-text">{entry.title}</strong><span className="text-xs text-san14-text-dim">{entry.meta}</span></div>)}
        </div>
      ) : <p className="mt-3 border-l-2 border-san14-gold-dim bg-san14-panel/50 px-4 py-3 text-sm text-san14-text-dim">{empty}</p>}
    </section>
  );
}

function MissionsPanel({
  state,
  feedback,
  busy,
  onAction,
}: {
  state: GameState;
  feedback: string;
  busy: boolean;
  onAction: (taskId: string, action: MissionActionId) => Promise<void>;
}) {
  const missions = Object.entries(state.任务);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-7">
        <PanelHeading eyebrow="STRATEGY" title="战略任务" description="当前目标与阶段进度统一归档" />

        <section className="mt-7 border-l-2 border-san14-accent bg-[rgba(48,24,20,0.7)] px-5 py-4" aria-labelledby="crisis-heading">
          <p className="text-xs tracking-[0.18em] text-[#d99785]">当前危机</p>
          <h2 id="crisis-heading" className="mt-2 text-xl font-semibold text-[#f0c9bb]">{state.基础信息.当前危机}</h2>
          <p className="mt-2 text-sm leading-6 text-san14-text-dim">{state.基础信息.时代大势}</p>
        </section>

        <section className="mt-8" aria-labelledby="missions-heading">
          <SectionTitle id="missions-heading" title="任务簿" />
          {feedback && <p className="mt-3 border-l-2 border-san14-gold bg-san14-panel/70 px-4 py-3 text-sm text-san14-text" aria-live="polite">{feedback}</p>}
          {missions.length > 0 ? (
            <div className="mt-3 divide-y divide-san14-gold-dim/30 border-y border-san14-gold-dim/40">
              {missions.map(([key, mission]) => {
                const [legacyCurrent = 0, legacyGoal = 1] = mission.进度.split('/').map(Number);
                const current = mission._规则?.当前 ?? legacyCurrent;
                const goal = mission._规则?.目标 ?? legacyGoal;
                const progress = Math.min(100, Math.round((current / Math.max(1, goal)) * 100));
                const active = mission.状态 === '进行中' || mission.状态 === '执行中';
                const ready = mission.状态 === '可结算' || mission.状态 === '待结算';
                const terminal = mission.状态 === '已完成' || mission.状态 === '已失败';
                return (
                  <article key={key} className="grid gap-4 px-2 py-5 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium text-san14-gold-bright">{key.replaceAll('_', ' · ')}</h3>
                        <span className="border border-san14-gold-dim/50 px-2 py-0.5 text-[10px] text-san14-text-dim">{mission.任务类型 || '委任'} · {mission.难度 || '常'}</span>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-san14-text-dim">{mission.描述 || mission.当前阶段}</p>
                      <div className="mt-3 h-1.5 overflow-hidden bg-black/35" aria-label={`任务进度 ${mission.进度 || '0'}`}>
                        <div className="h-full bg-san14-gold transition-[width] duration-300" style={{ width: `${progress}%` }} />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-san14-text-dim">
                        <span>阶段 {mission.当前阶段 || '未定'}</span>
                        <span>期限 {mission.截止时间 || '无'}</span>
                        <span>奖励 {mission.奖励 || '无'}</span>
                      </div>
                    </div>
                    <div className="flex min-w-0 flex-col gap-3 lg:items-end">
                      <div className="flex items-center gap-3 text-xs">
                        <span className={ready ? 'text-[#d8b15b]' : terminal ? 'text-san14-text-dim' : 'text-san14-text'}>{mission.状态 || '待接受'}</span>
                        <span className="tabular-nums text-san14-text-dim">{mission.进度 || `0/${goal}`}</span>
                      </div>
                      <div className="flex min-h-10 flex-wrap gap-2 lg:justify-end">
                        {(mission.状态 === '待接受' || mission.状态 === '未接受') && (
                          <Button type="button" disabled={busy} onClick={() => onAction(key, 'accept')} className="h-10 bg-san14-gold-deep text-san14-ink hover:bg-san14-gold"><Play />接受</Button>
                        )}
                        {active && (
                          <Button type="button" disabled={busy} onClick={() => onAction(key, 'advance')} className="h-10 bg-san14-gold-deep text-san14-ink hover:bg-san14-gold"><ListChecks />推进</Button>
                        )}
                        {ready && (
                          <Button type="button" disabled={busy} onClick={() => onAction(key, 'complete')} className="h-10 bg-[#8d6e2f] text-[#fff4cf] hover:bg-[#a8873f]"><CheckCircle2 />结算</Button>
                        )}
                        {!terminal && mission.状态 !== '待接受' && mission.状态 !== '未接受' && (
                          <Button type="button" variant="ghost" disabled={busy} onClick={() => onAction(key, 'fail')} className="h-10 text-[#c98f82] hover:bg-[#5b2924]/35 hover:text-[#e5b2a7]"><X />放弃</Button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState icon={ListChecks} title="尚无正式任务" body="叙事中的明确委任与战略目标会写入任务簿；当前可先处理上方危机。" />
          )}
        </section>
      </div>
    </div>
  );
}

function RecordsPanel({ state }: { state: GameState }) {
  const events = Object.entries(state.事件).reverse();
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6 sm:py-7">
        <PanelHeading eyebrow="CHRONICLES" title="大事纪要" description={`保留最近 ${Math.min(events.length, 20)} 条状态事件`} />
        {events.length > 0 ? (
          <ol className="relative mt-7 border-l border-san14-gold-dim/50 pl-6">
            {events.map(([key, event]) => (
              <li key={key} className="relative pb-7 last:pb-0">
                <span className="absolute -left-[1.7rem] top-1.5 size-3 border border-san14-gold bg-san14-ink shadow-gold" />
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><time className="text-xs text-san14-gold-deep">{event.时间 || '时间未载'}</time><span className="text-xs text-san14-text-faint">{event.地点 || '地点未载'} · {event.类型 || '杂记'}</span></div>
                <p className="mt-2 text-sm leading-6 text-san14-text">{event.摘要 || event.影响 || '此事尚待记述。'}</p>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState icon={BookOpenText} title="尚无纪事" body="内政、军务、回合推进和 LLM 状态写回都会在此留下记录。" />
        )}
      </div>
    </div>
  );
}

function ContextRail({ state, game, onOpenChronicle }: { state: GameState; game: UseGameResult; onOpenChronicle: () => void }) {
  const headquarters = state.军事.兵马.本部;
  return (
    <aside className="hidden w-72 shrink-0 overflow-y-auto border-l border-san14-gold-dim/45 bg-[rgba(24,18,13,0.9)] xl:block" aria-label="当前态势">
      <div className="relative h-56 overflow-hidden border-b border-san14-gold-dim/40 bg-[radial-gradient(circle_at_50%_80%,rgba(201,169,81,0.18),transparent_58%)]">
        <Portrait name={state.主角.姓名} compact />
        <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(transparent,rgba(13,9,7,0.96))] px-5 pb-4 pt-10">
          <p className="text-xs text-san14-gold-deep">{state.主角.身份类型} · {state.主角.官职}</p>
          <h2 className="mt-1 text-2xl font-semibold text-san14-gold-bright">{state.主角.姓名}</h2>
        </div>
      </div>

      <dl className="divide-y divide-san14-gold-dim/25 px-5 py-2 text-sm">
        <ContextDatum icon={MapPin} label="驻地" value={state.主角.所在地域} />
        <ContextDatum icon={CalendarClock} label="时令" value={`${state.基础信息.年份}年${state.基础信息.月份}月${formatPeriod(state.基础信息.日期)}`} />
        <ContextDatum icon={Swords} label="本部" value={formatNumber(headquarters?.数量 ?? 0)} />
        <ContextDatum icon={Shield} label="训练" value={headquarters?.训练 || '未整'} />
      </dl>

      <div className="border-t border-san14-gold-dim/35 p-5">
        <p className="text-xs tracking-[0.16em] text-san14-gold-deep">CURRENT CRISIS</p>
        <p className="mt-2 text-sm leading-6 text-san14-text">{state.基础信息.当前危机}</p>
      </div>

      <div className="space-y-2 border-t border-san14-gold-dim/35 p-5">
        <Button type="button" disabled={Boolean(game.blockingError) || game.isGenerating} onClick={game.endTurn} className="h-11 w-full bg-san14-gold-deep text-san14-ink hover:bg-san14-gold">
          <CalendarClock />结束本旬
        </Button>
        <Button type="button" variant="outline" onClick={onOpenChronicle} className="h-10 w-full border-san14-gold-dim bg-san14-panel text-san14-text hover:bg-san14-panel3 hover:text-san14-gold-bright">
          <ScrollText />进入叙事
        </Button>
        <Button type="button" variant="ghost" disabled={!game.canUndo || Boolean(game.blockingError)} onClick={game.undo} className="h-9 w-full text-san14-text-dim hover:bg-white/5 hover:text-san14-text">
          <Undo2 />回档
        </Button>
      </div>
    </aside>
  );
}

function ContextDatum({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return <div className="flex min-h-11 items-center gap-2"><Icon className="size-4 text-san14-gold-deep" /><dt className="text-san14-text-dim">{label}</dt><dd className="ml-auto text-san14-text">{value}</dd></div>;
}

function Portrait({ name, compact = false }: { name: string; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [name]);
  const asset = getCharacterAsset(name);
  const src = asset.portraitUrl;

  if (failed) {
    return <div className={`${compact ? 'absolute inset-0' : 'h-64'} grid place-items-center bg-[radial-gradient(circle,rgba(201,169,81,0.15),transparent_65%)] text-6xl font-semibold text-san14-gold-deep`}>{name.slice(0, 1)}</div>;
  }

  return (
    <div className={compact ? 'absolute inset-0' : 'h-64 overflow-hidden bg-[radial-gradient(circle_at_50%_80%,rgba(201,169,81,0.18),transparent_60%)]'}>
      <img src={src} alt={`${name}立绘`} onError={() => setFailed(true)} draggable={false} style={{ objectPosition: asset.portraitPosition }} className="h-full w-full object-contain [filter:drop-shadow(0_0_14px_rgba(201,169,81,0.22))]" />
    </div>
  );
}

function PanelHeading({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div className="border-l-2 border-san14-gold pl-4">
      <p className="text-[10px] tracking-[0.24em] text-san14-gold-deep">{eyebrow}</p>
      <h2 className="mt-1 text-2xl font-semibold text-san14-gold-bright sm:text-3xl">{title}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-san14-text-dim">{description}</p>
    </div>
  );
}

function SectionTitle({ id, title, action, onAction }: { id?: string; title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="flex min-h-8 items-center gap-3 border-b border-san14-gold-dim/35 pb-2">
      <CircleDot className="size-3.5 text-san14-gold" />
      <h3 id={id} className="text-sm font-semibold text-san14-gold-bright">{title}</h3>
      {action && onAction && <button type="button" onClick={onAction} className="ml-auto min-h-8 px-1 text-xs text-san14-text-dim hover:text-san14-gold-bright focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-san14-gold">{action} <ChevronRight className="inline size-3.5" /></button>}
    </div>
  );
}

function Metric({ label, value, suffix }: { label: string; value: string; suffix?: string }) {
  return (
    <div className="min-h-24 border-b border-r border-san14-gold-dim/25 px-4 py-4 last:border-r-0 sm:min-h-28 sm:px-5">
      <p className="text-xs text-san14-text-dim">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-san14-gold-bright sm:text-3xl">{value}<span className="ml-1 text-xs font-normal text-san14-text-dim">{suffix}</span></p>
    </div>
  );
}

function EmptyState({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <div className="mt-3 flex min-h-36 items-center gap-4 border-y border-san14-gold-dim/35 bg-[rgba(36,27,20,0.42)] px-5 py-5">
      <span className="grid size-11 shrink-0 place-items-center border border-san14-gold-dim text-san14-gold-deep"><Icon className="size-5" /></span>
      <div><h3 className="text-sm font-medium text-san14-text">{title}</h3><p className="mt-1 text-sm leading-6 text-san14-text-dim">{body}</p></div>
    </div>
  );
}
