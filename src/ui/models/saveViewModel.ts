import type { SaveSlot } from '@/storage/saveManager';

export type SaveCardView = {
  id: string;
  name: string;
  ruler: string;
  faction: string;
  scenario: string;
  date: string;
  location: string;
  cityCount: number;
  troopCount: number;
  revision: number;
  updatedAt: number;
};

export function buildSaveCardView(slot: SaveSlot): SaveCardView {
  const state = slot.state;
  const troopCount = Object.values(state.军事.兵马)
    .reduce((total, army) => total + (army.数量 ?? 0), 0);

  return {
    id: slot.id,
    name: slot.name,
    ruler: state.主角.姓名,
    faction: state.势力.阵营名,
    scenario: state.基础信息.标题,
    date: `${state.基础信息.年份}年${state.基础信息.月份}月`,
    location: state.主角.所在地域,
    cityCount: Object.keys(state.属地).length,
    troopCount,
    revision: slot.revision,
    updatedAt: slot.updatedAt,
  };
}
