import type { GameState } from './state/schema';

export interface MonthlySettlementLog {
  年: number;
  月: number;
  金收入: number;
  石收入: number;
  石维护: number;
  石实收: number;
  粮秣不足: boolean;
  affectedArmies: string[];
  summary: string;
}

const moraleDown: Record<string, string> = {
  锐利: '高昂', 精练: '齐整', 高昂: '平稳', 齐整: '平稳', 平稳: '可用', 普通: '可用', 可用: '初集', 初集: '动摇', 动摇: '低落', 低落: '低落',
};

/**
 * 月度铁计算：收入来自玩家属地；军粮维护沿用 SAN14 每旬约兵力/30，
 * 一个游戏月按三旬合并，因此月维护约为总兵力/10。
 */
export function resolveMonthlySettlement(state: GameState): { newState: GameState; log: MonthlySettlementLog } {
  const draft = structuredClone(state);
  let 月 = draft.基础信息.月份 + 1;
  let 年 = draft.基础信息.年份;
  if (月 > 12) { 月 = 1; 年 += 1; }
  draft.基础信息.月份 = 月;
  draft.基础信息.年份 = 年;

  let 金收入 = 0;
  let 石收入 = 0;
  for (const 城 of Object.values(draft.属地)) {
    金收入 += Math.floor((城.商业值 ?? 0) * (城.开发率 ?? 0) * 0.1);
    石收入 += Math.floor((城._总产量 ?? 0) * 0.1);
  }

  const totalTroops = Object.values(draft.军事.兵马).reduce((sum, army) => sum + (army.数量 ?? 0), 0);
  const 石维护 = Math.ceil(totalTroops / 10);
  const availableStone = draft.经济.储备_石 + 石收入;
  const 粮秣不足 = availableStone < 石维护;
  const 石实收 = Math.max(0, availableStone - 石维护) - draft.经济.储备_石;
  draft.经济.储备_金 += 金收入;
  draft.经济.储备_石 = Math.max(0, availableStone - 石维护);

  const affectedArmies: string[] = [];
  if (粮秣不足) {
    for (const [name, army] of Object.entries(draft.军事.兵马)) {
      if ((army.数量 ?? 0) <= 0) continue;
      army.补给状态 = '匮乏';
      army.士气 = moraleDown[army.士气] ?? '动摇';
      army.兵马动态 = '军粮告急';
      affectedArmies.push(name);
    }
  }

  for (const relation of Object.values(draft.势力.外交关系)) {
    if (relation.状态 !== '同盟' || relation.盟约剩余月数 <= 0) continue;
    relation.盟约剩余月数 -= 1;
    if (relation.盟约剩余月数 === 0) {
      relation.状态 = '友好';
      relation.最近往来 = '盟约期满';
    }
  }

  const summary = 粮秣不足
    ? `月末入库金${金收入}、石${石收入}，军粮维护需石${石维护}，府库不足，${affectedArmies.join('、') || '部队'}补给告急。`
    : `月末入库金${金收入}、石${石收入}，军粮维护石${石维护}，净入石${石实收}。`;

  return {
    newState: draft,
    log: { 年, 月, 金收入, 石收入, 石维护, 石实收, 粮秣不足, affectedArmies, summary },
  };
}
