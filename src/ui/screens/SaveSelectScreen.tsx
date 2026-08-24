import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Castle,
  ChevronRight,
  Clock3,
  MapPin,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';

import { Button } from '@/ui/components/primitives/Button';
import { deleteSave, listSaves, type SaveSlot } from '@/storage/saveManager';
import { buildSaveCardView } from '@/ui/models/saveViewModel';
import { assetUrl } from '@/lib/assetUrl';
import { flushMemoryRagOutbox } from '@/engine/memory/memoryRagSync';

type SaveSelectScreenProps = {
  onBack: () => void;
  onLoad: (saveId: string) => void;
  onNewGame: () => void;
};

const formatUpdatedAt = (timestamp: number) => new Intl.DateTimeFormat('zh-CN', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(timestamp);

export default function SaveSelectScreen({ onBack, onLoad, onNewGame }: SaveSelectScreenProps) {
  const [saves, setSaves] = useState<SaveSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSaves(await listSaves());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取存档失败。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const remove = async (id: string) => {
    if (deleteTarget !== id) {
      setDeleteTarget(id);
      return;
    }
    setBusyId(id);
    setError('');
    try {
      await deleteSave(id);
      void flushMemoryRagOutbox().catch(() => undefined);
      setDeleteTarget('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '删除存档失败。');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden bg-san14-ink text-san14-text">
      <img src={assetUrl('main-bg.png')} alt="" className="fixed inset-0 h-full w-full object-cover opacity-20" draggable={false} />
      <div className="fixed inset-0 bg-[linear-gradient(105deg,rgba(13,9,7,0.98),rgba(24,18,13,0.9)_58%,rgba(13,9,7,0.96))]" />

      <div className="relative z-10 flex min-h-dvh flex-col">
        <header className="flex min-h-16 shrink-0 items-center border-b border-san14-gold-dim/50 bg-[rgba(18,13,10,0.92)] px-3 sm:px-6">
          <Button type="button" variant="ghost" size="icon-lg" onClick={onBack} aria-label="返回主菜单" title="返回主菜单" className="text-san14-text-dim hover:bg-san14-gold/10 hover:text-san14-gold-bright">
            <ArrowLeft />
          </Button>
          <div className="ml-3 min-w-0">
            <h1 className="text-lg font-semibold text-san14-gold-bright sm:text-xl">读取存档</h1>
            <p className="text-xs text-san14-text-dim">选择一个周目继续征途</p>
          </div>
          <Button type="button" variant="ghost" size="icon-lg" onClick={() => void refresh()} disabled={loading} aria-label="刷新存档" title="刷新存档" className="ml-auto text-san14-text-dim hover:bg-san14-gold/10 hover:text-san14-gold-bright">
            <RefreshCw className={loading ? 'motion-safe:animate-spin' : ''} />
          </Button>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-9">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-wrap items-end justify-between gap-4 border-l-2 border-san14-gold pl-4">
              <div>
                <p className="text-[10px] tracking-[0.24em] text-san14-gold-deep">PLAYTHROUGHS</p>
                <h2 className="mt-1 text-2xl font-semibold text-san14-gold-bright sm:text-3xl">周目档案</h2>
                <p className="mt-2 text-sm text-san14-text-dim">{loading ? '正在检索本地档案……' : `共 ${saves.length} 个可用存档`}</p>
              </div>
              <Button type="button" onClick={onNewGame} className="h-10 bg-san14-gold-deep text-san14-ink hover:bg-san14-gold">
                <Plus />新建周目
              </Button>
            </div>

            {error && <p role="alert" className="mt-5 border-l-2 border-san14-accent bg-[#301814] px-4 py-3 text-sm text-[#f0c9bb]">{error}</p>}

            {loading ? (
              <div className="mt-8 space-y-3" aria-label="正在读取存档">
                {[0, 1, 2].map((item) => <div key={item} className="h-32 animate-pulse border border-san14-gold-dim/25 bg-san14-panel/45 motion-reduce:animate-none" />)}
              </div>
            ) : saves.length > 0 ? (
              <div className="mt-8 grid gap-3 lg:grid-cols-2">
                {saves.map((slot) => {
                  const save = buildSaveCardView(slot);
                  const confirming = deleteTarget === slot.id;
                  return (
                    <article key={slot.id} className="border border-san14-gold-dim/45 bg-[rgba(36,27,20,0.72)] transition-colors hover:border-san14-gold/65">
                      <div className="flex min-h-32 gap-4 p-4 sm:p-5">
                        <div className="grid size-14 shrink-0 place-items-center border border-san14-gold-dim bg-san14-ink2 text-xl font-semibold text-san14-gold-bright shadow-inset">
                          {save.ruler.slice(0, 1)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate text-lg font-semibold text-san14-gold-bright">{save.name}</h3>
                              <p className="mt-1 text-xs text-san14-text-dim">{save.scenario} · 修订 {save.revision}</p>
                            </div>
                            <time className="flex items-center gap-1 text-[11px] text-san14-text-faint"><Clock3 className="size-3.5" />{formatUpdatedAt(save.updatedAt)}</time>
                          </div>
                          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
                            <SaveDatum icon={CalendarClock} value={save.date} />
                            <SaveDatum icon={MapPin} value={save.location} />
                            <SaveDatum icon={Castle} value={`${save.cityCount}城`} />
                            <SaveDatum icon={Users} value={`${save.troopCount.toLocaleString('zh-CN')}兵`} />
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 border-t border-san14-gold-dim/30 bg-san14-ink2/65 px-3 py-2">
                        <Button type="button" variant="ghost" onClick={() => void remove(slot.id)} disabled={busyId === slot.id} className={confirming ? 'text-[#f0a28f] hover:bg-san14-accent/20 hover:text-white' : 'text-san14-text-dim hover:bg-san14-accent/15 hover:text-[#f0a28f]'}>
                          <Trash2 />{confirming ? '确认删除' : '删除'}
                        </Button>
                        {confirming && <Button type="button" variant="ghost" onClick={() => setDeleteTarget('')} className="text-san14-text-dim hover:bg-white/5 hover:text-san14-text">取消</Button>}
                        <Button type="button" onClick={() => { setBusyId(slot.id); onLoad(slot.id); }} disabled={Boolean(busyId)} className="ml-auto bg-san14-gold-deep text-san14-ink hover:bg-san14-gold">
                          <Shield />继续此局<ChevronRight />
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="mt-8 flex min-h-64 flex-col items-center justify-center border-y border-san14-gold-dim/35 bg-san14-panel/35 px-5 text-center">
                <Castle className="size-10 text-san14-gold-deep" />
                <h3 className="mt-4 text-lg font-medium text-san14-text">尚无可用周目</h3>
                <p className="mt-2 max-w-md text-sm leading-6 text-san14-text-dim">创建第一局后，人物、地图、事件和对话历史会统一保存在本机。</p>
                <Button type="button" onClick={onNewGame} className="mt-5 bg-san14-gold-deep text-san14-ink hover:bg-san14-gold"><Plus />开始新局</Button>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function SaveDatum({ icon: Icon, value }: { icon: typeof MapPin; value: string }) {
  return <span className="flex min-w-0 items-center gap-1.5 text-san14-text-dim"><Icon className="size-3.5 shrink-0 text-san14-gold-deep" /><span className="truncate">{value}</span></span>;
}
