import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { Html, MapControls } from '@react-three/drei';
import { ArrowLeft, Download, Eraser, LocateFixed, MousePointer2, Paintbrush, Plus, Trash2, Undo2, Upload } from 'lucide-react';
import { BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Object3D } from 'three';
import type { HexLayout } from '@loyalj/hex-world';
import type { GameState } from '@/engine/state/schema';
import {
  createSan14HexLayout,
  hexOffsetToWorld,
  HEX_GRID_COLUMNS,
  HEX_GRID_ROWS,
  HEX_SIZE,
  type HexOffset,
} from '@/ui/maps/san14HexMap';
import {
  createHexRegionDraftFile,
  hexCellKey,
  HEX_REGION_DRAFT_STORAGE_KEY,
  sanitizeHexRegionDraft,
  type HexRegionDraft,
} from '@/ui/maps/hexRegionDraft';
import {
  cityTerritoryUnitId,
  CITY_TERRITORY_DRAFT_STORAGE_KEY,
  createEmptyCityTerritoryDraft,
  getTerritoryUnits,
  sanitizeCityTerritoryDraft,
  type CityTerritoryDraft,
} from '@/ui/maps/cityTerritoryDraft';

type Props = {
  state: GameState;
  onBack: () => void;
};

const GRID_COLORS = [0x162d31, 0x1c3839] as const;
const GRID_EDGE_COLOR = 0x6f8882;
const REGION_COLORS = [0xe1a93b, 0x43c7a5, 0xb277e8, 0xd4775f, 0x65a6dc, 0xb6c95d] as const;

function defaultRegionDraft(): HexRegionDraft[] {
  return [{ id: 'region-1', name: '中原样板区', cells: [] }];
}

function readRegionDraft(): HexRegionDraft[] {
  if (typeof window === 'undefined') return defaultRegionDraft();
  try {
    const raw = window.localStorage.getItem(HEX_REGION_DRAFT_STORAGE_KEY);
    const parsed = raw ? sanitizeHexRegionDraft(JSON.parse(raw)) : [];
    return parsed.length > 0 ? parsed : defaultRegionDraft();
  } catch {
    return defaultRegionDraft();
  }
}

function readCityTerritoryDraft(): CityTerritoryDraft {
  if (typeof window === 'undefined') return createEmptyCityTerritoryDraft();
  try {
    const raw = window.localStorage.getItem(CITY_TERRITORY_DRAFT_STORAGE_KEY);
    return raw ? sanitizeCityTerritoryDraft(JSON.parse(raw)) : createEmptyCityTerritoryDraft();
  } catch {
    return createEmptyCityTerritoryDraft();
  }
}

export default function Map3DProbeScreen({ state, onBack }: Props) {
  const [selectedCell, setSelectedCell] = useState<HexOffset>({
    col: Math.floor(HEX_GRID_COLUMNS / 2),
    row: Math.floor(HEX_GRID_ROWS / 2),
  });
  const [hoveredCell, setHoveredCell] = useState<HexOffset>();
  const [sceneRevision, setSceneRevision] = useState(0);
  const [regions, setRegions] = useState<HexRegionDraft[]>(readRegionDraft);
  const [history, setHistory] = useState<HexRegionDraft[][]>([]);
  const [activeRegionId, setActiveRegionId] = useState('region-1');
  const [regionName, setRegionName] = useState('中原样板区');
  const [editing, setEditing] = useState(true);
  const [notice, setNotice] = useState('草稿仅保存在本机浏览器');
  const [territoryDraft, setTerritoryDraft] = useState<CityTerritoryDraft>(readCityTerritoryDraft);
  const [territoryHistory, setTerritoryHistory] = useState<CityTerritoryDraft[]>([]);
  const [activeUnitId, setActiveUnitId] = useState(cityTerritoryUnitId('洛阳'));
  const [territoryMode, setTerritoryMode] = useState(true);
  const regionsRef = useRef(regions);
  const paintingRef = useRef(false);
  const strokeHistoryRef = useRef(false);
  const importRef = useRef<HTMLInputElement>(null);
  const territoryImportRef = useRef<HTMLInputElement>(null);
  const activeCell = hoveredCell ?? selectedCell;
  const activeRegion = regions.find((region) => region.id === activeRegionId) ?? regions[0];
  const regionByCell = useMemo(() => {
    const map = new Map<string, number>();
    regions.forEach((region, index) => region.cells.forEach((cell) => map.set(hexCellKey(cell), index)));
    return map;
  }, [regions]);
  const territoryUnits = useMemo(getTerritoryUnits, []);
  const activeUnit = territoryUnits.find((unit) => unit.id === activeUnitId) ?? territoryUnits[0];
  const activeCityUnits = territoryUnits.filter((unit) => unit.cityName === activeUnit?.cityName);
  const activeCityCellCount = activeCityUnits.reduce((total, unit) => total + (territoryDraft.units[unit.id] ?? []).length, 0);
  const activeCityIndex = Math.max(0, territoryUnits.findIndex((unit) => unit.cityName === activeUnit?.cityName));
  const territoryByCell = useMemo(() => {
    const map = new Map<string, number>();
    const cityIndexes = new Map<string, number>();
    territoryUnits.forEach((unit) => {
      if (!cityIndexes.has(unit.cityName)) cityIndexes.set(unit.cityName, cityIndexes.size);
      for (const cell of territoryDraft.units[unit.id] ?? []) map.set(hexCellKey(cell), cityIndexes.get(unit.cityName) ?? 0);
    });
    return map;
  }, [territoryDraft, territoryUnits]);
  const displayByCell = territoryMode ? territoryByCell : regionByCell;

  regionsRef.current = regions;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(HEX_REGION_DRAFT_STORAGE_KEY, JSON.stringify(createHexRegionDraftFile(regions)));
  }, [regions]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(CITY_TERRITORY_DRAFT_STORAGE_KEY, JSON.stringify(territoryDraft));
  }, [territoryDraft]);

  useEffect(() => {
    const stopPainting = () => {
      paintingRef.current = false;
      strokeHistoryRef.current = false;
    };
    window.addEventListener('pointerup', stopPainting);
    window.addEventListener('pointercancel', stopPainting);
    return () => {
      window.removeEventListener('pointerup', stopPainting);
      window.removeEventListener('pointercancel', stopPainting);
    };
  }, []);

  useEffect(() => {
    if (activeRegion && regionName !== activeRegion.name) setRegionName(activeRegion.name);
  }, [activeRegion, regionName]);

  useEffect(() => {
    document.body.style.cursor = hoveredCell ? 'crosshair' : '';
    return () => { document.body.style.cursor = ''; };
  }, [hoveredCell]);

  const commitRegions = (next: HexRegionDraft[], recordHistory = true) => {
    if (recordHistory) setHistory((items) => [...items.slice(-19), regionsRef.current]);
    regionsRef.current = next;
    setRegions(next);
  };

  const paintCell = (cell: HexOffset, erase: boolean, recordHistory: boolean) => {
    const current = regionsRef.current;
    const activeId = activeRegionId || current[0]?.id;
    if (!activeId) return;
    const currentRegion = current.find((region) => region.id === activeId);
    if (!currentRegion) return;
    const key = hexCellKey(cell);
    const alreadyInActive = currentRegion.cells.some((item) => hexCellKey(item) === key);
    const next = current.map((region) => ({ ...region, cells: region.cells.filter((item) => hexCellKey(item) !== key) }));
    if (!erase && !alreadyInActive) {
      const target = next.find((region) => region.id === activeId);
      if (target) target.cells = [...target.cells, cell];
    } else if (!erase && alreadyInActive) {
      return;
    }
    if (JSON.stringify(next) !== JSON.stringify(current)) commitRegions(next, recordHistory);
  };

  const commitTerritory = (next: CityTerritoryDraft, recordHistory = true) => {
    if (recordHistory) setTerritoryHistory((items) => [...items.slice(-19), territoryDraft]);
    setTerritoryDraft(next);
    setNotice('固定辖域草稿已更新');
  };

  const paintTerritoryCell = (cell: HexOffset, erase: boolean, recordHistory: boolean) => {
    if (!activeUnit) return;
    const key = hexCellKey(cell);
    const nextUnits = Object.fromEntries(Object.entries(territoryDraft.units).map(([id, cells]) => [
      id,
      cells.filter((item) => hexCellKey(item) !== key),
    ]));
    if (!erase) nextUnits[activeUnit.id] = [...(nextUnits[activeUnit.id] ?? []), cell];
    const next = { ...territoryDraft, units: nextUnits };
    if (JSON.stringify(next) !== JSON.stringify(territoryDraft)) commitTerritory(next, recordHistory);
  };

  const handlePaintStart = (cell: HexOffset, erase: boolean) => {
    setSelectedCell(cell);
    setHoveredCell(cell);
    setNotice(erase ? `正在擦除 C${cell.col} / R${cell.row}` : `正在刷选 C${cell.col} / R${cell.row}`);
    paintingRef.current = true;
    const recordHistory = !strokeHistoryRef.current;
    strokeHistoryRef.current = true;
    if (territoryMode) paintTerritoryCell(cell, erase, recordHistory);
    else paintCell(cell, erase, recordHistory);
  };

  const handlePaintEnd = () => {
    paintingRef.current = false;
    strokeHistoryRef.current = false;
  };

  const undo = () => {
    if (territoryMode) {
      const previous = territoryHistory.at(-1);
      if (!previous) return;
      setTerritoryHistory((items) => items.slice(0, -1));
      setTerritoryDraft(previous);
      setNotice('已撤销上一次固定辖域操作');
      return;
    }
    const previous = history.at(-1);
    if (!previous) return;
    setHistory((items) => items.slice(0, -1));
    regionsRef.current = previous;
    setRegions(previous);
    setNotice('已撤销上一次区域操作');
  };

  const clearActiveRegion = () => {
    if (territoryMode) {
      if (!activeUnit || (territoryDraft.units[activeUnit.id] ?? []).length === 0) return;
      commitTerritory({ ...territoryDraft, units: { ...territoryDraft.units, [activeUnit.id]: [] } });
      setNotice(`已清空「${activeUnit.name}」`);
      return;
    }
    if (!activeRegion || activeRegion.cells.length === 0) return;
    commitRegions(regions.map((region) => region.id === activeRegion.id ? { ...region, cells: [] } : region));
    setNotice(`已清空「${activeRegion.name}」`);
  };

  const createRegion = () => {
    const id = `region-${Date.now()}`;
    const name = regionName.trim() || `区域 ${regions.length + 1}`;
    commitRegions([...regions, { id, name, cells: [] }]);
    setActiveRegionId(id);
    setRegionName(name);
    setNotice(`已创建「${name}」`);
  };

  const renameRegion = (value: string) => {
    setRegionName(value);
    if (!activeRegion) return;
    const nextName = value.trim().slice(0, 40) || '未命名区域';
    commitRegions(regions.map((region) => region.id === activeRegion.id ? { ...region, name: nextName } : region), false);
  };

  const exportDraft = () => {
    const blob = new Blob([JSON.stringify(createHexRegionDraftFile(regions), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'san14-hex-region-draft.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice('区域草稿已导出');
  };

  const importDraft = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const imported = sanitizeHexRegionDraft(JSON.parse(await file.text()));
      if (imported.length === 0) throw new Error('没有有效区域');
      commitRegions(imported);
      setActiveRegionId(imported[0].id);
      setRegionName(imported[0].name);
      setNotice(`已导入 ${imported.length} 个区域`);
    } catch {
      setNotice('导入失败：请检查 JSON 格式和格子坐标');
    }
  };

  const exportTerritory = () => {
    const blob = new Blob([JSON.stringify(territoryDraft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'san14-city-territory-draft.json';
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice('固定辖域 JSON 已导出');
  };

  const importTerritory = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const imported = sanitizeCityTerritoryDraft(JSON.parse(await file.text()));
      setTerritoryHistory((items) => [...items.slice(-19), territoryDraft]);
      setTerritoryDraft(imported);
      setNotice('固定辖域 JSON 已导入');
    } catch {
      setNotice('导入失败：请检查固定辖域 JSON');
    }
  };

  return (
    <div className="game-runtime relative h-dvh min-h-[36rem] overflow-hidden bg-[#081214] text-[#eef0e7]">
      <header className="absolute inset-x-0 top-0 z-30 flex min-h-16 items-center gap-3 border-b border-[#9cb6aa]/25 bg-[#0b181b]/96 px-3 sm:px-5">
        <button type="button" onClick={onBack} aria-label="返回中枢" className="flex min-h-11 items-center gap-2 px-2 text-sm text-white/70 transition hover:text-[#e8d28c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7bd6e]">
          <ArrowLeft className="size-5" />
          <span className="hidden sm:inline">返回中枢</span>
        </button>
        <div className="min-w-0 border-l border-white/10 pl-3">
          <p className="truncate text-[10px] tracking-[0.2em] text-[#9eb1a7]">HEX GRID FOUNDATION</p>
          <h1 className="truncate text-base font-semibold text-white sm:text-lg">网格区域工作台</h1>
        </div>
        <div className="ml-auto hidden text-right text-xs sm:block">
          <p className="text-white/45">{state.基础信息.年份}年{state.基础信息.月份}月</p>
          <p className="mt-0.5 text-[#d9c277]">{HEX_GRID_COLUMNS} × {HEX_GRID_ROWS} · {HEX_GRID_COLUMNS * HEX_GRID_ROWS} 格</p>
        </div>
        <button type="button" onClick={() => setSceneRevision((value) => value + 1)} aria-label="重置镜头" title="重置镜头" className="grid size-11 shrink-0 place-items-center border border-white/10 bg-[#122327] text-white/65 transition hover:border-[#d7bd6e]/60 hover:text-[#ead99a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7bd6e]">
          <LocateFixed className="size-5" />
        </button>
      </header>

      <div className="absolute inset-0" aria-label="平铺六边形坐标网格">
        <Canvas
          key={sceneRevision}
          frameloop="always"
          dpr={[1, 1.35]}
          camera={{ position: [0, 108, 0], fov: 48, near: 0.1, far: 260 }}
          gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
          onPointerMissed={() => setHoveredCell(undefined)}
          fallback={<div role="status" className="grid h-full place-items-center bg-[#081214] text-sm text-white/55">当前设备无法创建 3D 画布</div>}
        >
          <Suspense fallback={null}>
            <FlatGridScene
              selectedCell={selectedCell}
              hoveredCell={hoveredCell}
              editing={editing}
              regionByCell={displayByCell}
              onSelect={setSelectedCell}
              onHover={setHoveredCell}
              onPaintStart={handlePaintStart}
              onPaintMove={(cell, erase) => {
                if (!paintingRef.current) return;
                if (territoryMode) paintTerritoryCell(cell, erase, false);
                else paintCell(cell, erase, false);
              }}
              onPaintEnd={handlePaintEnd}
            />
          </Suspense>
        </Canvas>
      </div>

      <div className="pointer-events-none absolute left-3 top-20 z-20 border border-[#9cb6aa]/25 bg-[rgba(8,18,20,0.92)] px-3 py-2 text-[10px] text-white/65 shadow-xl sm:left-5">
        <p className="tracking-[0.16em] text-[#d7c486]">BASE GRID</p>
        <p className="mt-1">每格等面积 · {editing ? '点击或拖拽刷选区域' : '点击查看坐标'}</p>
      </div>

      <aside className="absolute right-3 top-20 z-20 max-h-[calc(100dvh-12rem)] w-[min(22rem,calc(100%-1.5rem))] overflow-y-auto border border-[#9cb6aa]/30 bg-[rgba(8,18,20,0.96)] p-3 shadow-xl sm:right-5 sm:w-[22rem]">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#ecd58f]"><Paintbrush className="size-4" />固定辖域划分</div>
          <button type="button" onClick={() => setEditing((value) => !value)} className={`border px-2 py-1 text-[10px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7bd6e] ${editing ? 'border-[#d7bd6e]/70 bg-[#3a3018] text-[#f0d98a]' : 'border-white/15 text-white/55'}`}>
            {editing ? '编辑中' : '查看'}
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-1 border border-white/10 bg-[#0d1b1e] p-1 text-[10px]">
          <button type="button" onClick={() => setTerritoryMode(true)} className={`min-h-8 ${territoryMode ? 'bg-[#3a3018] text-[#f0d98a]' : 'text-white/50'}`}>固定辖域</button>
          <button type="button" onClick={() => setTerritoryMode(false)} className={`min-h-8 ${!territoryMode ? 'bg-[#1e3432] text-[#9fe0c8]' : 'text-white/50'}`}>自定义草稿</button>
        </div>
        {territoryMode ? (
          <>
            <select value={activeUnit?.id ?? ''} onChange={(event) => setActiveUnitId(event.target.value)} aria-label="固定辖域单元" className="mt-2 w-full border border-white/15 bg-[#122327] px-2 py-2 text-xs text-white outline-none focus:border-[#d7bd6e]">
              {territoryUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.cityName} / {unit.name} · {(territoryDraft.units[unit.id] ?? []).length}格</option>)}
            </select>
            <p className="mt-2 flex items-start gap-2 border-l-2 border-[#d7bd6e] bg-[#2b2515] px-2 py-2 text-[10px] leading-5 text-[#e9d99d]"><span className="mt-1 size-2 shrink-0" style={{ backgroundColor: `#${REGION_COLORS[activeCityIndex % REGION_COLORS.length].toString(16).padStart(6, '0')}` }} /><span>城池范围 = 城本体 + 下属郡县/关所；当前「{activeUnit?.cityName}」已划分 {activeCityCellCount} 格，每格只归一个固定单元。</span></p>
          </>
        ) : (
          <>
            <div className="mt-2 flex gap-2">
              <select value={activeRegion?.id ?? ''} onChange={(event) => setActiveRegionId(event.target.value)} className="min-w-0 flex-1 border border-white/15 bg-[#122327] px-2 py-2 text-xs text-white outline-none focus:border-[#d7bd6e]">
                {regions.map((region) => <option key={region.id} value={region.id}>{region.name} · {region.cells.length}格</option>)}
              </select>
              <button type="button" onClick={createRegion} aria-label="新建区域" title="新建区域" className="grid size-9 shrink-0 place-items-center border border-white/15 bg-[#122327] text-[#d9c277] hover:border-[#d7bd6e]"><Plus className="size-4" /></button>
            </div>
            <input value={regionName} onChange={(event) => renameRegion(event.target.value)} aria-label="区域名称" className="mt-2 w-full border border-white/15 bg-[#0d1b1e] px-2 py-2 text-xs text-white outline-none focus:border-[#d7bd6e]" />
          </>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
          <button type="button" onClick={undo} disabled={territoryMode ? territoryHistory.length === 0 : history.length === 0} className="flex min-h-9 items-center justify-center gap-1 border border-white/15 text-white/70 transition hover:border-[#d7bd6e] disabled:cursor-not-allowed disabled:opacity-35"><Undo2 className="size-3.5" />撤销</button>
          <button type="button" onClick={clearActiveRegion} disabled={territoryMode ? !(territoryDraft.units[activeUnit?.id ?? ''] ?? []).length : !activeRegion?.cells.length} className="flex min-h-9 items-center justify-center gap-1 border border-white/15 text-white/70 transition hover:border-[#d7bd6e] disabled:cursor-not-allowed disabled:opacity-35"><Trash2 className="size-3.5" />清空当前区</button>
          <button type="button" onClick={territoryMode ? exportTerritory : exportDraft} className="flex min-h-9 items-center justify-center gap-1 border border-[#8b6f3a]/70 bg-[#2a2416] text-[#e8cd80] transition hover:border-[#d7bd6e]"><Download className="size-3.5" />导出 JSON</button>
          <button type="button" onClick={() => (territoryMode ? territoryImportRef.current : importRef.current)?.click()} className="flex min-h-9 items-center justify-center gap-1 border border-[#8b6f3a]/70 bg-[#2a2416] text-[#e8cd80] transition hover:border-[#d7bd6e]"><Upload className="size-3.5" />导入 JSON</button>
          <input ref={importRef} type="file" accept="application/json,.json" onChange={importDraft} className="hidden" />
          <input ref={territoryImportRef} type="file" accept="application/json,.json" onChange={importTerritory} className="hidden" />
        </div>
        <div className="mt-3 flex items-start gap-2 border-l-2 border-[#43c7a5] bg-[#102321] px-2 py-2 text-[10px] leading-5 text-white/65"><Eraser className="mt-0.5 size-3.5 shrink-0 text-[#9cb6aa]" /><span>拖拽刷选；按住 Shift 或 Ctrl 擦除。{notice}</span></div>
      </aside>

      <aside className="absolute inset-x-3 bottom-3 z-20 border border-[#9cb6aa]/30 bg-[rgba(8,18,20,0.95)] px-4 py-3 shadow-xl sm:bottom-5 sm:left-5 sm:right-auto sm:w-[19rem]">
        <div className="flex items-center gap-2 text-xs font-medium text-[#ecd58f]"><MousePointer2 className="size-4" />当前网格坐标</div>
        <div className="mt-2 flex items-end justify-between gap-4">
          <div>
            <p className="font-mono text-2xl tracking-[0.04em] text-white">C{selectedCell.col} / R{selectedCell.row}</p>
            <p className="mt-1 text-[11px] text-white/45">{hoveredCell ? `指针所在：C${hoveredCell.col} / R${hoveredCell.row}` : editing ? '拖拽可连续刷选格子' : '点击任意格子进行选取'}</p>
          </div>
          <div className="text-right text-[10px] text-white/45">
            <p>列 0–{HEX_GRID_COLUMNS - 1}</p>
            <p>行 0–{HEX_GRID_ROWS - 1}</p>
          </div>
        </div>
      </aside>

      <div className="pointer-events-none absolute bottom-3 right-3 z-20 hidden border border-white/10 bg-[rgba(8,18,20,0.88)] px-3 py-2 text-[10px] text-white/45 sm:bottom-5 sm:right-5 sm:block">
        {activeCell ? `C${activeCell.col} / R${activeCell.row}` : '移动指针查看坐标'}
      </div>
    </div>
  );
}

function FlatGridScene({ selectedCell, hoveredCell, editing, regionByCell, onSelect, onHover, onPaintStart, onPaintMove, onPaintEnd }: {
  selectedCell: HexOffset;
  hoveredCell?: HexOffset;
  editing: boolean;
  regionByCell: ReadonlyMap<string, number>;
  onSelect: (cell: HexOffset) => void;
  onHover: (cell?: HexOffset) => void;
  onPaintStart: (cell: HexOffset, erase: boolean) => void;
  onPaintMove: (cell: HexOffset, erase: boolean) => void;
  onPaintEnd: () => void;
}) {
  const { size } = useThree();
  const layout = useMemo(createSan14HexLayout, []);
  const mobile = size.width < 640;
  return (
    <>
      <color attach="background" args={['#081214']} />
      <ambientLight intensity={1.2} />
      <directionalLight position={[-8, 18, 8]} intensity={1.2} color="#dce6d2" />
      <FlatHexGrid
        layout={layout}
        selectedCell={selectedCell}
        hoveredCell={hoveredCell}
        editing={editing}
        regionByCell={regionByCell}
        onSelect={onSelect}
        onHover={onHover}
        onPaintStart={onPaintStart}
        onPaintMove={onPaintMove}
        onPaintEnd={onPaintEnd}
      />
      <GridMarker cell={selectedCell} layout={layout} selected />
      {hoveredCell && <GridMarker cell={hoveredCell} layout={layout} />}
      <ResponsiveGridControls mobile={mobile} editing={editing} />
    </>
  );
}

function ResponsiveGridControls({ mobile, editing }: { mobile: boolean; editing: boolean }) {
  const { camera, invalidate } = useThree();
  useEffect(() => {
    const position: [number, number, number] = mobile ? [0, 132, 0] : [0, 108, 0];
    camera.position.set(...position);
    if ('fov' in camera) camera.fov = mobile ? 48 : 42;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, invalidate, mobile]);
  return <MapControls makeDefault enabled={!editing} enableDamping dampingFactor={0.08} minDistance={14} maxDistance={180} minPolarAngle={0.15} maxPolarAngle={1.45} screenSpacePanning={false} target={[0, 0, 0]} />;
}

function FlatHexGrid({ layout, selectedCell, hoveredCell, editing, regionByCell, onSelect, onHover, onPaintStart, onPaintMove, onPaintEnd }: {
  layout: HexLayout;
  selectedCell: HexOffset;
  hoveredCell?: HexOffset;
  editing: boolean;
  regionByCell: ReadonlyMap<string, number>;
  onSelect: (cell: HexOffset) => void;
  onHover: (cell?: HexOffset) => void;
  onPaintStart: (cell: HexOffset, erase: boolean) => void;
  onPaintMove: (cell: HexOffset, erase: boolean) => void;
  onPaintEnd: () => void;
}) {
  const fillRef = useRef<InstancedMesh>(null);
  const { invalidate } = useThree();
  const instanceCount = HEX_GRID_COLUMNS * HEX_GRID_ROWS;
  const edgeGeometry = useMemo(() => createFlatHexEdgeGeometry(layout), [layout]);

  useLayoutEffect(() => {
    const fillMesh = fillRef.current;
    if (!fillMesh) return;
    const helper = new Object3D();
    const color = new Color();
    for (let row = 0; row < HEX_GRID_ROWS; row += 1) {
      for (let col = 0; col < HEX_GRID_COLUMNS; col += 1) {
        const index = row * HEX_GRID_COLUMNS + col;
        const position = hexOffsetToWorld(layout, { col, row });
        helper.position.set(position.x, 0, position.z);
        helper.scale.set(0.985, 1, 0.985);
        helper.rotation.set(0, 0, 0);
        helper.updateMatrix();
        fillMesh.setMatrixAt(index, helper.matrix);
        const regionIndex = regionByCell.get(`C${col}/R${row}`);
        const isSelected = col === selectedCell.col && row === selectedCell.row;
        const isHovered = col === hoveredCell?.col && row === hoveredCell.row;
        color.setHex(isSelected ? 0xffd866 : isHovered ? 0x72e7c0 : regionIndex === undefined ? GRID_COLORS[(col + row) % GRID_COLORS.length] : REGION_COLORS[regionIndex % REGION_COLORS.length]);
        fillMesh.setColorAt(index, color);
      }
    }
    fillMesh.instanceMatrix.needsUpdate = true;
    if (fillMesh.instanceColor) fillMesh.instanceColor.needsUpdate = true;
    invalidate();
  }, [hoveredCell, invalidate, layout, regionByCell, selectedCell]);

  const getCell = (event: { instanceId?: number; stopPropagation: () => void }): HexOffset | undefined => {
    if (event.instanceId === undefined) return;
    event.stopPropagation();
    return { col: event.instanceId % HEX_GRID_COLUMNS, row: Math.floor(event.instanceId / HEX_GRID_COLUMNS) };
  };

  const handleViewClick = (event: ThreeEvent<MouseEvent>) => {
    const cell = getCell(event);
    if (cell) onSelect(cell);
  };

  const handlePaintStart = (event: ThreeEvent<PointerEvent>) => {
    const cell = getCell(event);
    if (cell) onPaintStart(cell, event.shiftKey || event.ctrlKey);
  };

  const handlePaintMove = (event: ThreeEvent<PointerEvent>) => {
    const cell = getCell(event);
    if (cell) {
      onHover(cell);
      if (editing && event.buttons === 1) onPaintMove(cell, event.shiftKey || event.ctrlKey);
    }
  };

  return (
    <group>
      <instancedMesh
        ref={fillRef}
        args={[undefined, undefined, instanceCount]}
        receiveShadow
        onClick={!editing ? handleViewClick : undefined}
        onPointerDown={editing ? handlePaintStart : undefined}
        onPointerUp={editing ? onPaintEnd : undefined}
        onPointerMove={handlePaintMove}
        onPointerOut={() => onHover(undefined)}
      >
      <cylinderGeometry args={[HEX_SIZE, HEX_SIZE, 0.06, 6, 1, false, 0]} />
        <meshBasicMaterial vertexColors />
      </instancedMesh>
      <lineSegments geometry={edgeGeometry} raycast={() => null}>
        <lineBasicMaterial color={GRID_EDGE_COLOR} transparent opacity={0.7} />
      </lineSegments>
    </group>
  );
}

function createFlatHexEdgeGeometry(layout: HexLayout) {
  const positions: number[] = [];
  const radius = HEX_SIZE * 1.006;
  for (let row = 0; row < HEX_GRID_ROWS; row += 1) {
    for (let col = 0; col < HEX_GRID_COLUMNS; col += 1) {
      const center = hexOffsetToWorld(layout, { col, row });
      for (let vertex = 0; vertex < 6; vertex += 1) {
        const startAngle = (layout.orientation.startAngle + vertex) * Math.PI / 3;
        const endAngle = (layout.orientation.startAngle + ((vertex + 1) % 6)) * Math.PI / 3;
        positions.push(
          center.x + Math.cos(startAngle) * radius, 0.045, center.z + Math.sin(startAngle) * radius,
          center.x + Math.cos(endAngle) * radius, 0.045, center.z + Math.sin(endAngle) * radius,
        );
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return geometry;
}

function GridMarker({ cell, layout, selected = false }: { cell: HexOffset; layout: HexLayout; selected?: boolean }) {
  const position = hexOffsetToWorld(layout, cell);
  return (
    <Html position={[position.x, 0.16, position.z]} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
      <div className={`whitespace-nowrap border px-2 py-1 font-mono text-[10px] font-semibold shadow-[0_1px_5px_rgba(0,0,0,0.9)] ${selected ? 'border-[#f0d98a] bg-[rgba(35,31,16,0.96)] text-[#f8e7a5]' : 'border-[#93b5a5]/70 bg-[rgba(8,18,20,0.94)] text-[#d0e0d5]'}`}>
        C{cell.col} / R{cell.row}
      </div>
    </Html>
  );
}
