import { getScenario } from '@/content/scenarios';
import { buildStartingRoster } from '@/content/startingRoster';
import { createInitialState } from './initialState';
import type { GameState } from './schema';

export interface CharacterSetup {
  剧本ID: string;
  姓名: string;
  性别: '男' | '女';
  年龄: number;
  身份类型: '君主' | '武将' | '自定义';
  阵营: string;
  所在地域: string;
  据点: string[];
  武将数: number;
  势力领袖?: string;
  官职?: string;
  主义: '王道' | '霸道' | '我道' | '割据' | '名利' | '礼教';
  五维: { 统率: number; 武力: number; 智力: number; 政治: number; 魅力: number };
  初始危机: string;
  开场正文?: string;
}

export function createNewGameState(setup: CharacterSetup): GameState {
  const state = createInitialState();
  const scenario = getScenario(setup.剧本ID);

  if (scenario) {
    state.基础信息.剧本ID = scenario.id;
    state.基础信息.年份 = scenario.年份;
    state.基础信息.月份 = scenario.月份;
  }

  const ownedCities = setup.身份类型 === '君主' ? setup.据点 : [];
  for (const city of ownedCities) {
    state.属地[city] = {
      _户数: 5000,
      _人口: 20000,
      _耕地面积: 1000,
      _亩产: 3,
      _总产量: 3000,
      商业值: 500,
      开发率: 0.5,
      动向: '',
      归属阵营: setup.阵营,
      郡: {},
    };
  }

  state.主角.姓名 = setup.姓名;
  state.主角.性别 = setup.性别;
  state.主角.年龄 = setup.年龄;
  state.主角.身份类型 = setup.身份类型;
  state.主角.阵营 = setup.阵营;
  state.主角.所在地域 = setup.所在地域;
  state.主角.官职 = setup.身份类型 === '君主' ? '主公' : setup.官职 ?? '属将';

  state.势力.阵营名 = setup.阵营;
  state.势力.阵营领袖 = setup.势力领袖 ?? setup.姓名;
  state.势力.阵营动态 = setup.初始危机;
  state.武将能力.主义 = setup.主义;
  state.武将能力.五维 = { ...setup.五维 };
  state.基础信息.当前危机 = setup.初始危机;
  state.基础信息.标题 = scenario?.名称 ?? setup.初始危机;
  state.人际.部下 = setup.身份类型 === '君主'
    ? buildStartingRoster(setup.阵营, state.基础信息.年份)
    : {};

  state.任务.主线_立足 = {
    任务类型: '主线',
    难度: '中',
    状态: '待接受',
    描述: `稳定${setup.所在地域}局势，完成两项军府行动。`,
    发布人: setup.势力领袖 ?? setup.阵营,
    发布地点: setup.所在地域,
    当前阶段: '整顿军府',
    进度: '0/2',
    截止时间: '三个月内',
    奖励: '金100 · 石200',
    惩罚: '民心与军心受损',
    _规则: {
      目标: 2,
      当前: 0,
      奖励_金: 100,
      奖励_石: 200,
      奖励_钱: 0,
      奖励_匹: 0,
      推进钩子: [
        'dev:inspect', 'dev:develop', 'dev:conscript', 'dev:train',
        'military:reorganize', 'military:resupply', 'military:drill', 'military:prepare',
      ],
      期限月数: 3,
      剩余月数: 3,
      已结算: false,
    },
  };

  state.任务.军务_整军待发 = {
    任务类型: '军务',
    难度: '中',
    状态: '待接受',
    描述: '完成三项本部战备军令，使军械、训练与辎重足以支撑出征。',
    发布人: setup.阵营,
    发布地点: setup.所在地域,
    当前阶段: '校点本部',
    进度: '0/3',
    截止时间: '四个月内',
    奖励: '金150 · 石300',
    惩罚: '错失整军时机',
    _规则: {
      目标: 3,
      当前: 0,
      奖励_金: 150,
      奖励_石: 300,
      奖励_钱: 0,
      奖励_匹: 0,
      推进钩子: ['military:reorganize', 'military:resupply', 'military:drill', 'military:prepare'],
      期限月数: 4,
      剩余月数: 4,
      已结算: false,
    },
  };
  state.任务.军务_编制先锋 = {
    任务类型: '军务', 难度: '低', 状态: '待接受', 描述: '从本部分编一支新部队，并任命一名主将。',
    发布人: setup.阵营, 发布地点: setup.所在地域, 当前阶段: '筹建先锋', 进度: '0/2', 截止时间: '无',
    奖励: '金50 · 石100', 惩罚: '无',
    _规则: { 目标: 2, 当前: 0, 奖励_金: 50, 奖励_石: 100, 奖励_钱: 0, 奖励_匹: 0, 推进钩子: ['army:create', 'army:appoint'], 期限月数: 0, 剩余月数: 0, 已结算: false },
  };

  // Demo 阶段用阵营规模派生确定性开局资源，后续由剧本数据替换。
  state.经济.储备_金 = setup.身份类型 === '君主' ? Math.max(1000, setup.据点.length * 500) : 300;
  state.经济.储备_石 = setup.身份类型 === '君主' ? Math.max(2000, setup.据点.length * 1000) : 600;
  state.势力.阵营仓储.金 = state.经济.储备_金;
  state.势力.阵营仓储.石 = state.经济.储备_石;
  state.势力.外交关系 = Object.fromEntries((scenario?.势力 ?? [])
    .filter((force) => force.名称 !== setup.阵营)
    .map((force) => [force.名称, { 关系值: 0, 状态: '中立' as const, 盟约剩余月数: 0, 最近往来: '尚未往来' }]));
  state.军事.兵马.本部 = {
    数量: setup.身份类型 === '君主' ? Math.max(3000, setup.武将数 * 300) : 1200,
    驻地: setup.所在地域,
    主将: setup.姓名,
    忠诚状况: '安定',
    补给状态: '充足',
    士气: '平稳',
    训练: '普通',
    装备: '基础军备',
    兵马动态: '整军待命',
    说明: '开局本部兵马',
  };

  return state;
}
