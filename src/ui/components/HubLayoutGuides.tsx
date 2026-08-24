import { useEffect, useState, type RefObject } from 'react';

type LayoutGuide = { id: string; label: string; left: number; top: number; width: number; height: number; centerX: number; centerY: number };
type LayoutPoint = { x: number; y: number };

export function HubLayoutGuides({ rootRef, visible }: { rootRef: RefObject<HTMLElement | null>; visible: boolean }) {
  const [items, setItems] = useState<LayoutGuide[]>([]);
  const [cursor, setCursor] = useState<LayoutPoint>();
  const [pinned, setPinned] = useState<LayoutPoint>();

  useEffect(() => {
    if (!visible) { setItems([]); return; }
    const root = rootRef.current;
    if (!root) return;
    const getPoint = (clientX: number, clientY: number): LayoutPoint | undefined => {
      const bounds = root.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      return {
        x: Math.min(100, Math.max(0, ((clientX - bounds.left) / bounds.width) * 100)),
        y: Math.min(100, Math.max(0, ((clientY - bounds.top) / bounds.height) * 100)),
      };
    };
    const update = () => {
      const bounds = root.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const next = Array.from(root.querySelectorAll<HTMLElement>('[data-layout-id]')).map((element) => {
        const rect = element.getBoundingClientRect();
        const left = ((rect.left - bounds.left) / bounds.width) * 100;
        const top = ((rect.top - bounds.top) / bounds.height) * 100;
        const width = (rect.width / bounds.width) * 100;
        const height = (rect.height / bounds.height) * 100;
        return {
          id: element.dataset.layoutId ?? '',
          label: element.dataset.layoutLabel ?? element.dataset.layoutId ?? '',
          left, top, width, height,
          centerX: left + width / 2,
          centerY: top + height / 2,
        };
      });
      setItems(next);
    };
    const onPointerMove = (event: PointerEvent) => setCursor(getPoint(event.clientX, event.clientY));
    const onPointerLeave = () => setCursor(undefined);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      const isInteractive = Boolean(target.closest('button, a, input, select, textarea, [role="button"], [role="tab"]'));
      if (!isInteractive || event.altKey) {
        const point = getPoint(event.clientX, event.clientY);
        if (point) setPinned(point);
        if (event.altKey) { event.preventDefault(); event.stopPropagation(); }
      }
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(root);
    root.addEventListener('pointermove', onPointerMove, { passive: true });
    root.addEventListener('pointerleave', onPointerLeave);
    root.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerleave', onPointerLeave);
      root.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', update);
    };
  }, [rootRef, visible]);

  if (!visible) return null;
  const renderPoint = (point: LayoutPoint, kind: 'cursor' | 'pinned') => <>
    <span className={`absolute ${kind === 'cursor' ? 'bg-cyan-100/55' : 'bg-[#f3cf72]'}`} style={{ left: `${point.x}%`, top: 0, height: '100%', width: '1px' }} />
    <span className={`absolute ${kind === 'cursor' ? 'bg-cyan-100/55' : 'bg-[#f3cf72]'}`} style={{ top: `${point.y}%`, left: 0, width: '100%', height: '1px' }} />
    <span className={`absolute size-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border ${kind === 'cursor' ? 'border-cyan-100 bg-cyan-100/20' : 'border-[#ffe5a3] bg-[#c79c3f]/65 shadow-[0_0_18px_rgba(242,207,112,0.95)]'}`} style={{ left: `${point.x}%`, top: `${point.y}%` }} />
  </>;
  return <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden" aria-hidden="true">
    {Array.from({ length: 11 }, (_, index) => <span key={`v-${index}`} className="absolute inset-y-0 border-l border-cyan-200/10" style={{ left: `${index * 10}%` }} />)}
    {Array.from({ length: 11 }, (_, index) => <span key={`h-${index}`} className="absolute inset-x-0 border-t border-cyan-200/10" style={{ top: `${index * 10}%` }} />)}
    <div className="absolute right-3 top-3 border border-cyan-200/25 bg-[#07101d]/90 px-2 py-1.5 font-mono text-[10px] leading-5 tracking-[0.08em] text-cyan-100/80"><strong className="block text-cyan-50">LAYOUT GUIDE · UNIT %</strong><span>移动鼠标定位 · 点击空白锁点 · Alt+点击任意位置锁点</span></div>
    {items.map((item) => <div key={item.id} className="absolute border border-dashed border-cyan-200/65" style={{ left: `${item.left}%`, top: `${item.top}%`, width: `${item.width}%`, height: `${item.height}%` }}>
      <span className="absolute left-0 top-0 max-w-[14rem] whitespace-nowrap border border-cyan-200/35 bg-[#07101d]/90 px-1.5 py-0.5 font-mono text-[10px] text-cyan-50">{item.label} · {item.centerX.toFixed(1)}%, {item.centerY.toFixed(1)}%</span>
    </div>)}
    {cursor ? <><div className="absolute max-w-[13rem] whitespace-nowrap border border-cyan-100/45 bg-[#07101d]/95 px-2 py-1 font-mono text-[11px] text-cyan-50" style={{ left: `${Math.min(cursor.x + 1.5, 72)}%`, top: `${Math.min(cursor.y + 1.5, 92)}%` }}>光标 · x {cursor.x.toFixed(1)}% / y {cursor.y.toFixed(1)}%</div>{renderPoint(cursor, 'cursor')}</> : null}
    {pinned ? <><div className="absolute max-w-[15rem] whitespace-nowrap border border-[#e7c46d]/70 bg-[#21180b]/95 px-2 py-1 font-mono text-[11px] text-[#ffe5a3]" style={{ left: `${Math.min(pinned.x + 1.5, 68)}%`, top: `${Math.max(pinned.y - 5.5, 2)}%` }}>定位点 · x {pinned.x.toFixed(1)}% / y {pinned.y.toFixed(1)}%</div>{renderPoint(pinned, 'pinned')}</> : null}
  </div>;
}
