import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpenText,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Coins,
  Feather,
  Handshake,
  Hammer,
  Landmark,
  MapPinned,
  ScrollText,
  Send,
  Settings,
  Shield,
  Sparkles,
  Square,
  Swords,
  Users,
  Wheat,
  type LucideIcon,
} from 'lucide-react';

import { DEV_ACTIONS, type DevActionId } from '@/engine/devActions';
import { getArmyReadiness, getMilitaryActionAvailability, MILITARY_ACTIONS, type MilitaryActionId } from '@/engine/militaryActions';
import type { DiplomacyActionId } from '@/engine/diplomacyActions';
import type { MissionActionId } from '@/engine/missionActions';
import type { GameState } from '@/engine/state/schema';
import type { UseGameResult } from '@/ui/hooks/useGame';
import { getCharacterAsset } from '@/content/portrait';

type GameScreenProps = {
  game: UseGameResult;
  onBack: () => void;
  onSettings: () => void;
};

type PlayPage = 'story' | 'govern' | 'war' | 'people' | 'affairs' | 'chronicle';

const pages: Array<{ id: PlayPage; label: string; icon: LucideIcon }> = [
  { id: 'story', label: '叙事', icon: Feather },
  { id: 'govern', label: '内政', icon: Landmark },
  { id: 'war', label: '军务', icon: Swords },
  { id: 'people', label: '人物', icon: Users },
  { id: 'affairs', label: '事务', icon: ScrollText },
  { id: 'chronicle', label: '纪事', icon: BookOpenText },
];

const actionIcons: Record<DevActionId, LucideIcon> = {
  inspect: MapPinned,
  develop: Hammer,
  conscript: Users,
  train: Shield,
};

const militaryIcons: Record<MilitaryActionId, LucideIcon> = {
  reorganize: Building2,
  resupply: Wheat,
  drill: Shield,
  prepare: Swords,
};

const number = (value: number) => value.toLocaleString('zh-CN');
const period = (date: number) => date >= 21 ? '下旬' : date >= 11 ? '中旬' : '上旬';
const clock = (state: GameState) => `${state.基础信息.年份}年 ${state.基础信息.月份}月${period(state.基础信息.日期)}`;

/**
 * V2 playfield only changes Projection and interaction composition. All formal
 * state writes stay inside the existing UseGame command methods.
 */
export default function GameScreenReset({ game, onBack, onSettings }: GameScreenProps) {
  const [page, setPage] = useState<PlayPage>('story');
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const messageEnd = useRef<HTMLDivElement>(null);
  const { state } = game;

  useEffect(() => {
    if (page === 'story') messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [game.messages, page]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const command = input.trim();
    if (!command || game.isGenerating || game.blockingError) return;
    setInput('');
    await game.send(command);
  };

  const useDevAction = async (id: DevActionId) => setNotice(await game.applyDevAction(id, state.主角.所在地域));
  const useMilitaryAction = async (id: MilitaryActionId) => setNotice(await game.applyMilitaryAction(id));
  const useMissionAction = async (taskId: string, action: MissionActionId) => setNotice(await game.applyMissionAction(taskId, action));
  const useDiplomacyAction = async (target: string, action: DiplomacyActionId) => setNotice(await game.applyDiplomacyAction(target, action));

  return (
    <div className="playfield-v2">
      <div className="playfield-v2__paper-grain" aria-hidden="true" />
      <header className="playfield-v2__header">
        <button type="button" className="playfield-v2__seal" onClick={() => setPage('story')} aria-label="返回叙事卷轴" title="返回叙事卷轴">令</button>
        <div className="playfield-v2__title"><p>{state.势力.阵营名}</p><h1>{state.主角.姓名}的行旅</h1><span>{clock(state)} · {state.主角.所在地域}</span></div>
        <div className="playfield-v2__header-actions">
          <Resource icon={Coins} label="金" value={number(state.经济.储备_金)} />
          <Resource icon={Wheat} label="粮" value={number(state.经济.储备_石)} />
          <button type="button" className="playfield-v2__icon-button" onClick={onSettings} aria-label="打开系统设置" title="系统设置"><Settings /></button>
          <button type="button" className="playfield-v2__back-button" onClick={onBack}>返回中枢</button>
        </div>
      </header>

      <main className="playfield-v2__main" aria-label={`${pages.find((item) => item.id === page)?.label ?? '游玩'}页面`}>
        <aside className="playfield-v2__character-card">
          <Portrait name={state.主角.姓名} />
          <div className="playfield-v2__character-copy"><span>{state.主角.身份类型} · {state.主角.官职}</span><strong>{state.主角.姓名}</strong><p>驻守 {state.主角.所在地域}</p></div>
          <div className="playfield-v2__stat-grid">
            <Stat label="城池" value={`${Object.keys(state.属地).length} 座`} />
            <Stat label="兵马" value={number(Object.values(state.军事.兵马).reduce((total, army) => total + (army.数量 ?? 0), 0))} />
            <Stat label="任务" value={String(Object.keys(state.任务).length)} />
            <Stat label="纪事" value={String(Object.keys(state.事件).length)} />
          </div>
          <div className="playfield-v2__crisis"><CircleAlert /><p>{state.基础信息.当前危机}</p></div>
          <button type="button" className="playfield-v2__turn-button" disabled={Boolean(game.blockingError) || game.isGenerating} onClick={() => void game.endTurn()}><CalendarDays />结算本旬</button>
        </aside>

        <section className="playfield-v2__stage">
          {page === 'story' && <StoryStage game={game} input={input} onInput={setInput} onSubmit={submit} onSettings={onSettings} messageEnd={messageEnd} />}
          {page === 'govern' && <GovernStage state={state} notice={notice} onAction={useDevAction} />}
          {page === 'war' && <WarStage state={state} notice={notice} busy={game.isGenerating} onAction={useMilitaryAction} />}
          {page === 'people' && <PeopleStage state={state} />}
          {page === 'affairs' && <AffairsStage state={state} notice={notice} busy={game.isGenerating} onMission={useMissionAction} onDiplomacy={useDiplomacyAction} />}
          {page === 'chronicle' && <ChronicleStage state={state} />}
        </section>
      </main>

      <nav className="playfield-v2__dock" aria-label="游玩功能">
        {pages.map(({ id, label, icon: Icon }) => <button key={id} type="button" onClick={() => { setPage(id); setNotice(''); }} aria-current={page === id ? 'page' : undefined} className={page === id ? 'is-active' : ''}><span><Icon /></span>{label}</button>)}
      </nav>
    </div>
  );
}

function Resource({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return <div className="playfield-v2__resource"><Icon /><span>{label}</span><strong>{value}</strong></div>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div><span>{label}</span><strong>{value}</strong></div>;
}

function Portrait({ name }: { name: string }) {
  const [failed, setFailed] = useState(false);
  const asset = getCharacterAsset(name);
  useEffect(() => setFailed(false), [name]);
  return <div className="playfield-v2__portrait">{failed ? <span>{name.slice(0, 1)}</span> : <img src={asset.portraitUrl} alt={`${name}立绘`} draggable={false} onError={() => setFailed(true)} style={{ objectPosition: asset.portraitPosition }} />}</div>;
}

function StageTitle({ kicker, title, description, icon: Icon }: { kicker: string; title: string; description: string; icon: LucideIcon }) {
  return <header className="playfield-v2__stage-title"><span><Icon /></span><div><p>{kicker}</p><h2>{title}</h2><small>{description}</small></div></header>;
}

function StoryStage({ game, input, onInput, onSubmit, onSettings, messageEnd }: { game: UseGameResult; input: string; onInput: (value: string) => void; onSubmit: (event: FormEvent) => void; onSettings: () => void; messageEnd: React.RefObject<HTMLDivElement | null> }) {
  return <div className="playfield-v2__story-stage"><StageTitle kicker="CHRONICLE" title="行旅叙事" description="以自然语言行动，结果将通过正式回合链结算。" icon={Feather} />
    <div className="playfield-v2__messages">
      {game.messages.length ? game.messages.map((message, index) => <article key={`${message.role}-${index}`} className={`playfield-v2__message playfield-v2__message--${message.role}`}><span>{message.role === 'user' ? game.state.主角.姓名 : '史官'}</span><p>{message.content || (message.streaming ? '正在书写……' : '')}</p></article>) : <Empty icon={ScrollText} title="卷轴尚未展开" body="写下一句行动、对白或观察，让故事从此刻开始。" />}
      <div ref={messageEnd} />
    </div>
    {(game.error || game.blockingError || game.noConfig) && <div className="playfield-v2__model-note"><CircleAlert /><span>{game.blockingError || game.error || '尚未配置模型，内政与回合仍可继续。'}</span><button type="button" onClick={game.blockingError ? game.reloadCurrentSave : onSettings}>{game.blockingError ? '重新载入' : '配置模型'}</button></div>}
    <form className="playfield-v2__composer" onSubmit={onSubmit}><textarea value={input} disabled={Boolean(game.blockingError)} rows={2} onChange={(event) => onInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder="写下你的行动或对白……" aria-label="输入行动或对白" /><button type={game.isGenerating ? 'button' : 'submit'} disabled={Boolean(game.blockingError)} onClick={game.isGenerating ? game.stop : undefined} aria-label={game.isGenerating ? '停止生成' : '送出行动'}>{game.isGenerating ? <Square /> : <Send />}</button></form>
  </div>;
}

function GovernStage({ state, notice, onAction }: { state: GameState; notice: string; onAction: (id: DevActionId) => void | Promise<void> }) {
  const city = state.属地[state.主角.所在地域] ?? Object.values(state.属地)[0];
  return <div className="playfield-v2__scroll-stage"><StageTitle kicker="DOMINION" title="城府内政" description="每次政令都由本地公式结算，并写入本周目状态。" icon={Landmark} />
    {city ? <><section className="playfield-v2__metric-strip"><Stat label="城名" value={state.主角.所在地域} /><Stat label="人口" value={number(city._人口)} /><Stat label="商业" value={number(city.商业值)} /><Stat label="开发" value={`${Math.round(city.开发率 * 100)}%`} /></section><p className="playfield-v2__annotation">{city.动向 || '城中秩序平稳，等待新的政令。'}</p></> : <Empty icon={Landmark} title="尚无属地" body="取得第一座城池后，内政政令会在这里启用。" />}
    <ActionGrid actions={DEV_ACTIONS.map((action) => ({ id: action.id, title: action.名称, description: action.描述, meta: action.消耗, icon: actionIcons[action.id] }))} onAction={(id) => void onAction(id as DevActionId)} />{notice && <Notice value={notice} />}
  </div>;
}

function WarStage({ state, notice, busy, onAction }: { state: GameState; notice: string; busy: boolean; onAction: (id: MilitaryActionId) => void | Promise<void> }) {
  const headquarters = state.军事.兵马.本部;
  const readiness = headquarters ? getArmyReadiness(headquarters) : { value: 0, label: '未成军' };
  return <div className="playfield-v2__scroll-stage"><StageTitle kicker="WAR OFFICE" title="军务整备" description="战备、补给与兵力由引擎结算，叙事仅读取结果。" icon={Swords} />
    <section className="playfield-v2__readiness"><span>本部战备</span><strong>{readiness.label} <i>{readiness.value} / 100</i></strong><div><b style={{ width: `${readiness.value}%` }} /></div></section>
    <section className="playfield-v2__army-list">{Object.entries(state.军事.兵马).map(([name, army]) => <article key={name}><span><Swords /></span><div><strong>{name}</strong><p>主将 {army.主将 || state.主角.姓名} · 驻 {army.驻地 || state.主角.所在地域}</p></div><small>{number(army.数量 ?? 0)} 人</small></article>)}</section>
    <ActionGrid actions={MILITARY_ACTIONS.map((action) => { const availability = getMilitaryActionAvailability(state, action.id); return { id: action.id, title: action.名称, description: action.描述, meta: availability.enabled ? availability.costText : availability.reason, icon: militaryIcons[action.id], disabled: !availability.enabled || busy }; })} onAction={(id) => void onAction(id as MilitaryActionId)} />{notice && <Notice value={notice} />}
  </div>;
}

function PeopleStage({ state }: { state: GameState }) {
  const people = Object.values(state.人际.部下);
  return <div className="playfield-v2__scroll-stage"><StageTitle kicker="PEOPLE" title="人物名录" description="人物关系与能力是本周目正式状态的只读投影。" icon={Users} />
    <section className="playfield-v2__lead-profile"><Portrait name={state.主角.姓名} /><div><p>{state.主角.身份类型} · {state.武将能力.主义}</p><h3>{state.主角.姓名}</h3><span>{state.主角.官职} · {state.主角.年龄}岁</span><div className="playfield-v2__ability-row">{Object.entries(state.武将能力.五维).map(([label, value]) => <b key={label}><i>{label}</i>{value}</b>)}</div></div></section>
    <section className="playfield-v2__roster"><h3>麾下部属 <small>{people.length} 人</small></h3>{people.length ? people.map((person) => <article key={person.姓名}><span>{person.姓名.slice(0, 1)}</span><div><strong>{person.姓名}</strong><p>{person.官职 || '待任命'} · 忠诚 {person.忠诚}</p></div><small>{person.评价 || '尚待考察'}</small></article>) : <Empty icon={Users} title="尚无部属" body="招募到的新人物会归档在这里。" />}</section>
  </div>;
}

function AffairsStage({ state, notice, busy, onMission, onDiplomacy }: { state: GameState; notice: string; busy: boolean; onMission: (taskId: string, action: MissionActionId) => void | Promise<void>; onDiplomacy: (target: string, action: DiplomacyActionId) => void | Promise<void> }) {
  const missions = Object.entries(state.任务); const relations = Object.entries(state.势力.外交关系);
  return <div className="playfield-v2__scroll-stage"><StageTitle kicker="AFFAIRS" title="天下事务" description="任务和外交行动均通过领域命令修改正式状态。" icon={Handshake} />
    <section className="playfield-v2__affairs-section"><h3>任务簿</h3>{missions.length ? missions.map(([key, mission]) => { const canAccept = mission.状态 === '待接受' || mission.状态 === '未接受'; const canAdvance = mission.状态 === '进行中' || mission.状态 === '执行中'; const canComplete = mission.状态 === '可结算' || mission.状态 === '待结算'; return <article key={key}><div><strong>{key.replaceAll('_', ' · ')}</strong><p>{mission.描述 || mission.当前阶段} · {mission.进度 || '0/1'}</p></div>{canAccept && <button disabled={busy} onClick={() => void onMission(key, 'accept')}>接受</button>}{canAdvance && <button disabled={busy} onClick={() => void onMission(key, 'advance')}>推进</button>}{canComplete && <button disabled={busy} onClick={() => void onMission(key, 'complete')}>结算</button>}</article>; }) : <Empty icon={ScrollText} title="尚无事务" body="明确的战略目标会在这里成为可推进任务。" />}</section>
    <section className="playfield-v2__affairs-section"><h3>外交簿</h3>{relations.length ? relations.map(([target, relation]) => <article key={target}><div><strong>{target}</strong><p>{relation.状态 || '关系未定'}</p></div><button disabled={busy} onClick={() => void onDiplomacy(target, 'envoy')}>遣使</button></article>) : <Empty icon={Handshake} title="暂无线索" body="接触其他势力后，外交簿会显示在这里。" />}</section>{notice && <Notice value={notice} />}
  </div>;
}

function ChronicleStage({ state }: { state: GameState }) {
  const events = Object.entries(state.事件).reverse();
  return <div className="playfield-v2__scroll-stage"><StageTitle kicker="CHRONICLE" title="天下纪事" description="由回合、行动和剧情提交留下的正式记录。" icon={BookOpenText} />
    <ol className="playfield-v2__timeline">{events.length ? events.map(([key, event]) => <li key={key}><time>{event.时间 || '时间未载'} · {event.地点 || state.主角.所在地域}</time><p>{event.摘要 || event.影响 || '此事尚待记述。'}</p></li>) : <Empty icon={BookOpenText} title="纪事尚空" body="行动、结算与叙事提交后，大事会记录于此。" />}</ol>
  </div>;
}

function ActionGrid({ actions, onAction }: { actions: Array<{ id: string; title: string; description: string; meta: string; icon: LucideIcon; disabled?: boolean }>; onAction: (id: string) => void }) {
  return <div className="playfield-v2__action-grid">{actions.map(({ id, title, description, meta, icon: Icon, disabled }) => <button key={id} type="button" disabled={disabled} onClick={() => onAction(id)}><span><Icon /></span><strong>{title}</strong><p>{description}</p><small>{meta}</small><ChevronRight /></button>)}</div>;
}

function Notice({ value }: { value: string }) { return <p className="playfield-v2__notice" role="status"><Sparkles />{value}</p>; }
function Empty({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) { return <div className="playfield-v2__empty"><Icon /><div><strong>{title}</strong><p>{body}</p></div></div>; }
