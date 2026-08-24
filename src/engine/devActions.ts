// devActions.ts · 地图内政动作（本地脚本结算，阶段D-2 铁计算）
// 不走 LLM，纯数值公式 -> JsonPatch -> applyPatch
// 借鉴三国志14 内政指令（视察/开发/征兵/训练），公式简化
// 这是用户方向8的核心：铁计算在地图交互里完成，LLM 只管叙事

import { applyPatch, type JsonPatch } from './state/patch';
import type { GameState } from './state/schema';

export type DevActionId = 'inspect' | 'develop' | 'conscript' | 'train';

export interface DevActionDef {
  id: DevActionId;
  名称: string;
  分类: '内政' | '军事';
  描述: string;
  消耗: string;
}

export const DEV_ACTIONS: DevActionDef[] = [
  { id: 'inspect', 名称: '视察', 分类: '内政', 描述: '巡查属地，了解民情，小幅提升开发率', 消耗: '无' },
  { id: 'develop', 名称: '开发', 分类: '内政', 描述: '投入资金兴商劝农，提升商业与开发', 消耗: '金 100' },
  { id: 'conscript', 名称: '征兵', 分类: '军事', 描述: '征募青壮入伍，消耗粮草人口换兵力', 消耗: '金 50 · 石 200 · 人口 100' },
  { id: 'train', 名称: '训练', 分类: '军事', 描述: '操练本部兵马，提升士气与训练档位', 消耗: '金 30' },
];

// 士气/训练档位（有限状态机，每训练升一档，封顶）
const TIERS = ['初集', '可用', '齐整', '精练', '锐利'];
function nextTier(cur: string): string {
  const i = TIERS.indexOf(cur);
  if (i < 0) return TIERS[1];
  if (i >= TIERS.length - 1) return TIERS[i];
  return TIERS[i + 1];
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const floor = Math.floor;

export interface DevActionResult {
  ok: boolean;
  newState: GameState;
  errors: string[];
  applied: number;
  summary: string;
}

export function resolveDevAction(
  state: GameState,
  actionId: DevActionId,
  cityName: string,
): DevActionResult {
  const 城 = state.属地[cityName];
  if (!城) {
    return { ok: false, newState: state, errors: ['属地不存在: ' + cityName], applied: 0, summary: `${cityName} 不在你的治下。` };
  }

  const 五维 = state.武将能力.五维;
  const patches: JsonPatch[] = [];
  let summary = '';

  switch (actionId) {
    case 'inspect': {
      const before = 城.开发率;
      const after = clamp(before + 0.02 + 五维.政治 / 1000, 0, 1);
      patches.push({ op: 'replace', path: `/属地/${cityName}/开发率`, value: Number(after.toFixed(3)) });
      summary = `视察${cityName}，田畴井然。开发率 ${(after * 100).toFixed(0)}%（+${((after - before) * 100).toFixed(1)}%）`;
      break;
    }
    case 'develop': {
      const 金 = state.经济.储备_金;
      if (金 < 100) {
        return { ok: false, newState: state, errors: ['金不足'], applied: 0, summary: '金不足百，无从开发。' };
      }
      const 商业加 = 30 + floor(五维.政治 * 1.5);
      const 开发加 = clamp(城.开发率 + 0.04 + 五维.政治 / 2000, 0, 1);
      patches.push({ op: 'replace', path: '/经济/储备_金', value: 金 - 100 });
      patches.push({ op: 'replace', path: `/属地/${cityName}/商业值`, value: 城.商业值 + 商业加 });
      patches.push({ op: 'replace', path: `/属地/${cityName}/开发率`, value: Number(开发加.toFixed(3)) });
      summary = `投百金兴商贾于${cityName}，市井渐繁。商业 +${商业加}，开发率 ${(开发加 * 100).toFixed(0)}%`;
      break;
    }
    case 'conscript': {
      const 金 = state.经济.储备_金;
      const 石 = state.经济.储备_石;
      const 人口 = 城._人口;
      if (金 < 50 || 石 < 200) {
        return { ok: false, newState: state, errors: ['资源不足'], applied: 0, summary: '金粮不济，难以征兵。' };
      }
      if (人口 < 100) {
        return { ok: false, newState: state, errors: ['人口不足'], applied: 0, summary: `${cityName}丁口稀少，无兵可征。` };
      }
      const 征兵数 = 50 + floor(五维.魅力 / 2) + floor(五维.统率 / 3);
      patches.push({ op: 'replace', path: '/经济/储备_金', value: 金 - 50 });
      patches.push({ op: 'replace', path: '/经济/储备_石', value: 石 - 200 });
      patches.push({ op: 'replace', path: `/属地/${cityName}/_人口`, value: 人口 - 100 });
      const 本部 = state.军事.兵马.本部;
      if (本部) {
        patches.push({ op: 'replace', path: '/军事/兵马/本部/数量', value: (本部.数量 ?? 0) + 征兵数 });
      } else {
        patches.push({
          op: 'add',
          path: '/军事/兵马/本部',
          value: {
            数量: 征兵数, 驻地: cityName, 主将: state.主角.姓名,
            士气: '初集', 训练: '初集', 忠诚状况: '', 补给状态: '',
            装备: '', 兵马动态: '', 说明: '',
          },
        });
      }
      summary = `于${cityName}征兵 ${征兵数} 人，编入本部。耗金50石200，丁口减百。`;
      break;
    }
    case 'train': {
      const 金 = state.经济.储备_金;
      if (金 < 30) {
        return { ok: false, newState: state, errors: ['金不足'], applied: 0, summary: '金不足，难以犒军操练。' };
      }
      const 本部 = state.军事.兵马.本部;
      if (!本部) {
        return { ok: false, newState: state, errors: ['无本部兵马'], applied: 0, summary: '本部无兵，无可操练。' };
      }
      const 新士气 = nextTier(本部.士气 ?? '');
      const 新训练 = nextTier(本部.训练 ?? '');
      patches.push({ op: 'replace', path: '/经济/储备_金', value: 金 - 30 });
      patches.push({ op: 'replace', path: '/军事/兵马/本部/士气', value: 新士气 });
      patches.push({ op: 'replace', path: '/军事/兵马/本部/训练', value: 新训练 });
      summary = `操练本部兵马，士气${新士气}、训练${新训练}。耗金30。`;
      break;
    }
    default:
      return { ok: false, newState: state, errors: ['未知动作'], applied: 0, summary: '未知动作。' };
  }

  const result = applyPatch(state, patches);
  return { ok: result.errors.length === 0, newState: result.newState, errors: result.errors, applied: result.applied, summary };
}
