// characterArchive.ts · 历史武将档案查询
// 封装 characters.json 查询：按名字查历史档案（五维/战法/阵型/个性/政策/生卒）
// 用途：RosterPanel 人物详情页合并 state 运行时数据 + 历史档案
// 数据源：characters.json（1104 员武将，san14PK 全资料）
// 注意：本模块含 1.1MB JSON，随 RosterPanel lazy 加载，不进主 bundle
//       立绘 URL 规约见 ./portrait.ts（独立，主 bundle 可用）

import charactersData from './characters.json';

export interface CharacterArchive {
  姓名: string;
  性别: string;
  出生: number;
  登场: number;
  死亡: number;
  寿命: number;
  五维: { 统率: number; 武力: number; 智力: number; 政治: number; 魅力: number };
  主义: string;
  政策: { 名: string; Lv: number };
  个性: { 名称: string; 颜色: string; 效果描述: string }[];
  战法: { 名称: string; 类型: string; 效果描述: string }[];
  阵型: Record<string, string>;
}

const ARCHIVE = charactersData as unknown as Record<string, CharacterArchive>;

export function getCharacter(name: string): CharacterArchive | undefined {
  return ARCHIVE[name];
}
