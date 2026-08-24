import { useRef, useState, type CSSProperties } from 'react';
import { Crosshair, Home, LockKeyhole, Settings } from 'lucide-react';
import { assetUrl } from '@/lib/assetUrl';
import type { GameState } from '@/engine/state/schema';
import { HubLayoutGuides } from '@/ui/components/HubLayoutGuides';

type Props = {
  state: GameState;
  notice?: string;
  onPlay: () => void;
  onPrompt: () => void;
  onMemory: () => void;
  onVariables: () => void;
  onMap: () => void;
  onSettings: () => void;
  onHome: () => void;
};

export default function PlaythroughHubScreen(props: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [showGuides, setShowGuides] = useState(true);
  const ruler = props.state.主角.姓名 || '主公';
  const date = `${props.state.基础信息.年份}年${props.state.基础信息.月份}月`;
  return (
    <div ref={rootRef} data-layout-root="hub" className="relative min-h-dvh overflow-hidden bg-[#05090e] text-[#e8edf2]">
      <img src={assetUrl('hub-bg.png')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-90" draggable={false} />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(65,46,22,0.02)_0%,rgba(18,20,18,0.30)_62%,rgba(5,8,10,0.72)_100%)]" />
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/70 to-transparent" />

      <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between px-5 py-4 sm:px-8">
        <div>
          <p className="text-xs tracking-[0.28em] text-[#b89d62]">三国令 · 周目中枢</p>
          <h1 className="mt-1 text-xl font-semibold text-white">{ruler} <span className="ml-2 text-sm font-normal text-white/55">{date} · {props.state.主角.所在地域}</span></h1>
        </div>
        <div className="flex items-center gap-3"><div className="hidden text-right text-xs leading-5 text-white/45 sm:block">提示词 · 记忆 · 变量 · 叙事<br />同一周目，共享状态</div><button type="button" aria-label="切换中枢坐标标注" aria-pressed={showGuides} title="切换中枢坐标标注" onClick={() => setShowGuides((current) => !current)} className={`grid size-10 place-items-center border transition ${showGuides ? 'border-cyan-200/60 bg-cyan-100/10 text-cyan-100' : 'border-white/15 text-white/45 hover:text-white'}`}><Crosshair className="size-4" /></button></div>
      </header>
      {props.notice ? <p role="status" className="absolute inset-x-4 top-20 z-30 mx-auto max-w-md border border-[#d98b72]/45 bg-[#241714]/95 px-4 py-3 text-center text-sm text-[#f0b19d] sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2">{props.notice}</p> : null}

      <main className="relative z-10 min-h-dvh">
        <HubArtifactAction kind="book" layoutId="hub.memory" layoutLabel="记忆系统" position={{ x: 30.5, y: 27.3 }} label="记忆系统" onClick={props.onMemory} />
        <HubArtifactAction kind="fan" layoutId="hub.prompt" layoutLabel="提示词" position={{ x: 24.6, y: 60.2 }} label="提示词" onClick={props.onPrompt} />
        <HubArtifactAction kind="map" layoutId="hub.map" layoutLabel="战略地图" position={{ x: 67.4, y: 33.4 }} label="战略地图" onClick={props.onMap} locked />
        <HubArtifactAction kind="spear" layoutId="hub.variables" layoutLabel="变量系统" position={{ x: 70.4, y: 64.8 }} label="变量系统" onClick={props.onVariables} />
        <HubScrollAction position={{ x: 49.7, y: 72.5 }} onClick={props.onPlay} />
      </main>

      <footer className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-between bg-gradient-to-t from-black/80 to-transparent px-5 pb-5 pt-16 sm:px-8">
        <FooterButton layoutId="hub.home" layoutLabel="返回主菜单" icon={Home} label="返回主菜单" onClick={props.onHome} />
        <FooterButton layoutId="hub.settings" layoutLabel="系统设置" icon={Settings} label="系统设置" onClick={props.onSettings} align="right" />
      </footer>
      <HubLayoutGuides rootRef={rootRef} visible={showGuides} />
    </div>
  );
}

type ArtifactKind = 'fan' | 'book' | 'map' | 'spear';
type HubPosition = { x: number; y: number };

function HubArtifactAction({ kind, layoutId, layoutLabel, position, label, onClick, locked = false }: { kind: ArtifactKind; layoutId: string; layoutLabel: string; position: HubPosition; label: string; onClick: () => void; locked?: boolean }) {
  return <button type="button" data-layout-id={layoutId} data-layout-label={layoutLabel} onClick={onClick} disabled={locked} aria-label={locked ? `${label}暂未开放` : `打开${label}`} aria-describedby={locked ? `${layoutId}-status` : undefined} style={{ '--hub-x': `${position.x}%`, '--hub-y': `${position.y}%` } as CSSProperties} className={`hub-position hub-artifact hub-artifact--${kind} group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f1d784] ${locked ? 'cursor-not-allowed opacity-55 grayscale' : ''}`}>
    <span className="hub-artifact__glow" aria-hidden="true" />
    <span className="hub-artifact__object" aria-hidden="true">{kind === 'fan' ? <FanArt /> : kind === 'book' ? <BookArt /> : kind === 'map' ? <MapArt /> : <SpearArt />}</span>
    <span className="hub-artifact__caption"><b>{label}</b><i>{locked ? '暂未开放' : kind === 'fan' ? 'PROMPT' : kind === 'book' ? 'MEMORY / RAG' : kind === 'map' ? 'STRATEGIC MAP' : 'VARIABLES'}</i></span>
    {locked ? <span id={`${layoutId}-status`} className="absolute right-0 top-0 inline-flex items-center gap-1 border border-[#d6b86f]/55 bg-[#111721]/90 px-2 py-1 text-[10px] tracking-[0.16em] text-[#e8ce87] shadow-lg"><LockKeyhole className="size-3" />未开放</span> : null}
  </button>;
}

function HubScrollAction({ position, onClick }: { position: HubPosition; onClick: () => void }) {
  return <button type="button" data-layout-id="hub.play" data-layout-label="进入叙事" onClick={onClick} aria-label="进入叙事" style={{ '--hub-x': `${position.x}%`, '--hub-y': `${position.y}%` } as CSSProperties} className="hub-position hub-scroll-action group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f1d784]">
    <span className="hub-scroll__shadow" aria-hidden="true" />
    <span className="hub-scroll__paper" aria-hidden="true"><span className="hub-scroll__ink-wash" /><span className="hub-scroll__seal">启</span><span className="hub-scroll__paper-lines" /></span>
    <span className="hub-scroll__roll hub-scroll__roll--left" aria-hidden="true"><i /></span>
    <span className="hub-scroll__roll hub-scroll__roll--right" aria-hidden="true"><i /></span>
    <span className="hub-scroll__caption"><b>进入叙事</b><i>展开此卷</i></span>
  </button>;
}

function FanArt() {
  return <span className="fan-art"><i className="fan-art__silk" /><i className="fan-art__landscape" /><i className="fan-art__moon" /><i className="fan-art__handle" />{Array.from({ length: 9 }, (_, index) => <i key={index} className="fan-art__rib" style={{ '--rib': index } as CSSProperties} />)}</span>;
}

function BookArt() {
  return <span className="book-art"><i className="book-art__pages" /><i className="book-art__page-turn" /><i className="book-art__cover" /><i className="book-art__spine" /><i className="book-art__title">录</i><i className="book-art__cord" /></span>;
}

function MapArt() {
  return <span className="map-art"><i className="map-art__paper" /><i className="map-art__river" /><i className="map-art__route" />{Array.from({ length: 5 }, (_, index) => <i key={index} className={`map-art__mountain map-art__mountain--${index + 1}`} />)}<i className="map-art__marker map-art__marker--one" /><i className="map-art__marker map-art__marker--two" /><i className="map-art__compass">北</i></span>;
}

function SpearArt() {
  return <span className="spear-art"><i className="spear-art__shaft" /><i className="spear-art__head" /><i className="spear-art__socket" /><i className="spear-art__tassel">{Array.from({ length: 5 }, (_, index) => <b key={index} />)}</i><i className="spear-art__grip" /></span>;
}

function FooterButton({ icon: Icon, label, onClick, align, layoutId, layoutLabel }: { icon: typeof Home; label: string; onClick: () => void; align?: 'right'; layoutId: string; layoutLabel: string }) {
  return <button type="button" data-layout-id={layoutId} data-layout-label={layoutLabel} onClick={onClick} className={`flex min-h-12 items-center gap-3 text-sm text-white/65 transition hover:text-[#e2c477] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e2c477] ${align === 'right' ? 'flex-row-reverse' : ''}`}><Icon className="size-5" /><span>{label}</span></button>;
}
