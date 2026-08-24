import {
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent,
} from 'react';
import { LocateFixed, Minus, Plus } from 'lucide-react';

import { Button } from '@/ui/components/primitives/Button';
import { REGION_COLORS } from '@/content/cityData';
import { DEV_ACTIONS, type DevActionId } from '@/engine/devActions';
import type { GameState } from '@/engine/state/schema';
import { buildMapCityViews } from '@/ui/models/mapViewModel';

type MapPanelProps = {
  state: GameState;
  onDevAction: (actionId: DevActionId, cityName: string) => Promise<string>;
};

const REGION_CENTERS = [
  { name: '河北', cx: 71, cy: 20, r: 16 },
  { name: '西北', cx: 24, cy: 40, r: 16 },
  { name: '中原', cx: 60, cy: 48, r: 14 },
  { name: '荆楚', cx: 50, cy: 66, r: 14 },
  { name: '吴越', cx: 68, cy: 70, r: 16 },
  { name: '巴蜀', cx: 32, cy: 64, r: 16 },
] as const;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function hexPoints(cx: number, cy: number, size: number): string {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 180) * (60 * index - 30);
    return `${(cx + size * Math.cos(angle)).toFixed(2)},${(cy + size * Math.sin(angle)).toFixed(2)}`;
  }).join(' ');
}

export default function MapPanel({ state, onDevAction }: MapPanelProps) {
  const cities = useMemo(() => buildMapCityViews(state), [state]);
  const [selectedName, setSelectedName] = useState(state.主角.所在地域);
  const [feedback, setFeedback] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const selected = cities.find((city) => city.名称 === selectedName) ?? cities[0];
  const owners = [...new Map(cities.filter((city) => city.owner).map((city) => [city.owner, city.color])).entries()];

  const selectCity = (name: string) => {
    setSelectedName(name);
    setFeedback('');
  };

  const runAction = async (actionId: DevActionId) => {
    if (!selected?.isOwned) return;
    setFeedback(await onDevAction(actionId, selected.名称));
  };

  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    setZoom((current) => clamp(current * (event.deltaY > 0 ? 0.9 : 1.1), 0.65, 3.5));
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, x: event.clientX - pan.x, y: event.clientY - pan.y };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    setPan({ x: event.clientX - dragRef.current.x, y: event.clientY - dragRef.current.y });
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    selectCity(state.主角.所在地域);
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-[#0f0c09] lg:flex-row" aria-label="天下地图">
      <div
        className="relative min-h-[30rem] flex-1 touch-none cursor-grab overflow-hidden bg-[#17120d] active:cursor-grabbing lg:min-h-0"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <svg
          viewBox="0 0 100 85"
          className="h-full min-h-[30rem] w-full select-none lg:min-h-0"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: 'center' }}
          aria-label="三国城池地图"
        >
          <defs>
            <filter id="river-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="0.25" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
            <pattern id="hex-grid" width="4.2" height="3.6" patternUnits="userSpaceOnUse">
              <polygon points="2.1,0 4.2,1.05 4.2,2.55 2.1,3.6 0,2.55 0,1.05" fill="none" stroke="#c9a951" strokeWidth="0.04" opacity="0.14" />
            </pattern>
            <radialGradient id="map-vignette">
              <stop offset="0%" stopColor="#332a1d" />
              <stop offset="68%" stopColor="#1d1710" />
              <stop offset="100%" stopColor="#0d0907" />
            </radialGradient>
          </defs>

          <rect width="100" height="85" fill="url(#map-vignette)" />
          {REGION_CENTERS.map((region) => (
            <circle key={region.name} cx={region.cx} cy={region.cy} r={region.r} fill={REGION_COLORS[region.name]} />
          ))}
          <rect width="100" height="85" fill="url(#hex-grid)" />

          <path d="M 20,30 Q 40,28 55,32 T 80,30" stroke="#4386a5" strokeWidth="0.9" fill="none" opacity="0.68" filter="url(#river-glow)" />
          <path d="M 18,62 Q 38,64 55,66 T 84,68" stroke="#4386a5" strokeWidth="0.9" fill="none" opacity="0.62" filter="url(#river-glow)" />
          <path d="M 44,52 Q 48,58 50,64 T 52,73" stroke="#4386a5" strokeWidth="0.55" fill="none" opacity="0.5" />

          {cities.map((city) => {
            const size = city.是关隘 ? 1.2 : city.是都城 ? 1.85 : 1.45;
            const isSelected = selected?.名称 === city.名称;
            return (
              <g
                key={city.名称}
                role="button"
                tabIndex={0}
                aria-label={`${city.名称}，${city.owner || '无主'}`}
                onClick={() => selectCity(city.名称)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    selectCity(city.名称);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                {city.owner && !city.是关隘 && <circle cx={city.x} cy={city.y} r={size + 1.5} fill={city.color} opacity="0.18" />}
                {isSelected && <polygon points={hexPoints(city.x, city.y, size + 0.75)} fill="none" stroke="#f3d987" strokeWidth="0.35" />}
                <polygon
                  points={hexPoints(city.x, city.y, size)}
                  fill={city.是关隘 ? '#35312b' : city.color}
                  stroke={city.isOwned ? '#f3d987' : city.是都城 ? '#c9a951' : '#0d0907'}
                  strokeWidth={city.isOwned ? 0.5 : city.是都城 ? 0.35 : 0.2}
                />
                {city.isCurrent && (
                  <circle cx={city.x} cy={city.y} r={size + 1} fill="none" stroke="#d8f0db" strokeWidth="0.35" className="motion-safe:animate-pulse" />
                )}
                <text
                  x={city.x}
                  y={city.y - size - 0.65}
                  fontSize={isSelected ? 2.25 : city.是都城 ? 1.85 : 1.55}
                  fill={city.isCurrent ? '#d8f0db' : city.isOwned ? '#f3d987' : '#d1c4a5'}
                  textAnchor="middle"
                  style={{ paintOrder: 'stroke', stroke: '#0d0907', strokeWidth: 0.35, fontFamily: 'KaiTi, STKaiti, serif' }}
                >
                  {city.名称}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="absolute right-3 top-3 flex flex-col gap-1">
          <Button type="button" variant="outline" size="icon" onClick={() => setZoom((value) => clamp(value * 1.2, 0.65, 3.5))} aria-label="放大地图" title="放大地图" className="border-[#6f5a2c] bg-[#1e1711] text-[#e8cd80]"><Plus /></Button>
          <Button type="button" variant="outline" size="icon" onClick={() => setZoom((value) => clamp(value / 1.2, 0.65, 3.5))} aria-label="缩小地图" title="缩小地图" className="border-[#6f5a2c] bg-[#1e1711] text-[#e8cd80]"><Minus /></Button>
          <Button type="button" variant="outline" size="icon" onClick={resetView} aria-label="定位当前城池" title="定位当前城池" className="border-[#6f5a2c] bg-[#1e1711] text-[#d8f0db]"><LocateFixed /></Button>
        </div>

        <div className="absolute bottom-3 left-3 flex max-w-[72%] flex-wrap gap-x-3 gap-y-1 border border-[#6f5a2c]/45 bg-[rgba(13,9,7,0.86)] px-3 py-2 text-[10px] text-[#d4c4a8]">
          {owners.map(([owner, color]) => (
            <span key={owner} className="flex items-center gap-1.5"><span className="size-2" style={{ backgroundColor: color }} />{owner}</span>
          ))}
        </div>
      </div>

      <aside className="w-full shrink-0 overflow-y-auto border-t border-[#8b6f3a]/50 bg-[#18120d] p-5 lg:w-80 lg:border-l lg:border-t-0">
        {selected && <>
          <div className="border-b border-[#6f5a2c]/40 pb-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-semibold text-[#e8cd80]">{selected.名称}</h2>
                <p className="mt-1 text-xs text-[#9a8a6e]">{selected.州} · {selected.地区}{selected.是关隘 ? ' · 关隘' : selected.是都城 ? ' · 都城' : ''}</p>
              </div>
              {selected.isCurrent && <span className="border border-[#5a8a6a] bg-[#14251a] px-2 py-1 text-xs text-[#b9d2be]">驻地</span>}
            </div>
          </div>

          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3"><dt className="text-[#9a8a6e]">归属</dt><dd className="px-2 py-1 font-semibold text-white" style={{ backgroundColor: selected.owner ? selected.color : '#4b4841' }}>{selected.owner || '无主'}</dd></div>
            {selected.stats && <>
              <div className="flex items-center justify-between gap-3"><dt className="text-[#9a8a6e]">人口</dt><dd>{selected.stats.population.toLocaleString()}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-[#9a8a6e]">商业</dt><dd>{selected.stats.commerce.toLocaleString()}</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-[#9a8a6e]">开发</dt><dd>{Math.round(selected.stats.development * 100)}%</dd></div>
              <div className="flex items-center justify-between gap-3"><dt className="text-[#9a8a6e]">产量</dt><dd>{selected.stats.production.toLocaleString()}</dd></div>
            </>}
          </dl>

          <div className="mt-6 border-t border-[#6f5a2c]/40 pt-4">
            <h3 className="mb-3 text-sm font-semibold text-[#e8cd80]">城池指令</h3>
            {selected.isOwned ? (
              <div className="grid grid-cols-2 gap-2">
                {DEV_ACTIONS.map((action) => (
                  <Button
                    key={action.id}
                    type="button"
                    variant="outline"
                    onClick={() => runAction(action.id)}
                    title={`${action.描述}；${action.消耗}`}
                    className="h-10 border-[#6f5a2c] bg-[#2a2018] text-[#d4c4a8] hover:bg-[#3a2d20] hover:text-[#e8cd80]"
                  >
                    {action.名称}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="border-l-2 border-[#a0322a] bg-[#301814] px-3 py-2 text-sm text-[#e0b5a9]">该城不在本阵营治下。</p>
            )}
            {feedback && <p role="status" className="mt-3 border-l-2 border-[#5a8a6a] bg-[#14251a] px-3 py-2 text-sm leading-6 text-[#b9d2be]">{feedback}</p>}
          </div>
        </>}
      </aside>
    </section>
  );
}
