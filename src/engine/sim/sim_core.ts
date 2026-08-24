// @ts-nocheck
// sim_core.js · 三国志·乱世风云 世界模拟核心（sim core）
// ①干嘛: 照 契约/5_数值公式体系.md §1-6+§4A 实现，纯JS零ST/TH依赖，(SIM_STATE, event)->(新state,日志)
// ②关键点: 攻防贴原版硬逻辑(基数×∏系数)/自编伤亡·关系·钱粮·登用叛逃/8类事件桥/种子随机可复现
// ③易错点: 相性环状距离min(|a-b|,150-|a-b|)非abs/关系值-100~100非REL0-100/连携只看适性不看相性关系/个性正封顶50%负不封

// ============ §1 硬数据常量表（来自契约5 + V2.xlsx 实测） ============

// 兵力加成查表 Lv1~21（契约5 §1.1）
const SOLDIER_BONUS = [32,52,67,79,91,101,110,119,128,136,143,150,157,163,169,175,181,187,192,197,202];

// 统率 -> 兵力加成上限（契约5 §1.2，离散点，线性插值）
const COMMAND_CAP = {1:2,10:178,20:711,30:1600,40:2844,50:4444,60:6400,70:8711,80:11378,90:14400,100:17778,110:21122};
const COMMAND_CAP_KEYS = Object.keys(COMMAND_CAP).map(Number).sort((a,b)=>a-b);

// 阵型数值表（契约5 §1.3，V2 阵型说明 sheet 实测，14 阵型）
const FORMATIONS = {
  鱼鳞:{攻军:30,防御:30,攻城:13,破城:6,机动:14},
  锋矢:{攻军:45,防御:18,攻城:13,破城:8,机动:20},
  雁行:{攻军:30,防御:12,攻城:25,破城:5,机动:12},
  方圆:{攻军:10,防御:40,攻城:5,破城:5,机动:13},
  鹤翼:{攻军:15,防御:30,攻城:10,破城:10,机动:15},
  长蛇:{攻军:21,防御:21,攻城:10,破城:10,机动:18},
  锥行:{攻军:5,防御:5,攻城:5,破城:5,机动:26},
  井阑:{攻军:10,防御:20,攻城:70,破城:20,机动:9},
  冲车:{攻军:10,防御:18,攻城:15,破城:60,机动:10},
  投石:{攻军:14,防御:16,攻城:45,破城:45,机动:12},
  走舸:{攻军:16,防御:14,攻城:2,破城:2,机动:10},
  蒙冲:{攻军:20,防御:18,攻城:2,破城:2,机动:20},
  楼船:{攻军:28,防御:24,攻城:2,破城:2,机动:30},
  四夷:{攻军:45,防御:21,攻城:13,破城:5,机动:26},
};

// 个性攻防加成表（契约5 §1.4 节选，正=己方加成，负=减敌光环由调用方汇总）
const PERSONALITY = {
  奸雄:0.10, 神将:0.30, 任才:0.20, 神威:0.20, 矍铄:0.60,  // 己方正加成
  枭雄:-0.10, 神机:-0.30,  // 减敌（作用于敌方时为负）
};

// 战法表（demo 节选，攻防加成% + 伤害系数；全 135 战法见 创造选项.js）
const TACTICS = {
  魏武之强:{加成:0.50, 伤害系数:1.30},
  单骑驱:{加成:0.30, 伤害系数:1.20},
  天下无双:{加成:0.45, 伤害系数:1.25},
  神算:{加成:0.20, 伤害系数:1.15},
};

// 连携适性权重（契约5 §3，☆>◎>O>X）
const COOP_AFFINITY = {'☆':0.15, '◎':0.10, 'O':0.05, 'X':0};

// 关系事件权重（契约5 §4）
const REL_EVENTS = {
  并肩战胜:8, 赏赐:5, 谏言被纳:3, 救命:15,
  见死不救:-15, 背叛:-60, 杀亲:-80,
};

// 季节系数（契约5 §5）
const SEASON_MONEY = {春:0.9, 夏:0.9, 秋:1.1, 冬:1.1};   // 钱
const SEASON_GRAIN = {春:0.8, 夏:0.8, 秋:2.5, 冬:0.8};  // 粮（秋收）

// ============ 工具函数 ============

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

// 兵力 -> Lv（契约5 §1.1，3000人≈Lv3；floor 不 +1，对齐 §1.5 验算）
function soldierLv(soldiers) {
  return clamp(Math.floor((soldiers || 0) / 1000), 1, 21);
}

// 统率 -> 兵力加成上限（线性插值，契约5 §1.2）
function commandCap(统率) {
  if (统率 <= 1) return 2;
  if (统率 >= 110) return 21122;
  for (let i = 0; i < COMMAND_CAP_KEYS.length - 1; i++) {
    const a = COMMAND_CAP_KEYS[i], b = COMMAND_CAP_KEYS[i + 1];
    if (统率 >= a && 统率 <= b) {
      return COMMAND_CAP[a] + (COMMAND_CAP[b] - COMMAND_CAP[a]) * (统率 - a) / (b - a);
    }
  }
  return 21122;
}

// 确定性伪随机 mulberry32（契约5 §0.4，同 seed 同输出，可复现/移植）
function seededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 个性加成求和（查表，己方个性名数组）
function sumPersonality(names) {
  return (names || []).reduce((s, n) => s + (PERSONALITY[n] || 0), 0);
}

// 月份 -> 季节
function monthSeason(月份) {
  const m = 月份 || 1;
  if (m >= 3 && m <= 5) return '春';
  if (m >= 6 && m <= 8) return '夏';
  if (m >= 9 && m <= 11) return '秋';
  return '冬';
}

// 关系键（无序对）
function relKey(a, b) { return [a, b].sort().join('|'); }

// 相性环状距离（0~150 环, 0与150重合, 走最短弧, max 75）-- 契约5 §4
// 例: affinityDist(25,125)=50 (曹操-孙权环状), affinityDist(0,150)=0 (重合)
function affinityDist(a, b) {
  const d = Math.abs((a ?? 75) - (b ?? 75));
  return Math.min(d, 150 - d);
}

// ============ §1 部队攻防值（原版确切） ============
// unit: {统率, 兵力, 士气(0-100), 阵型, 个性:[名], 敌方光环, 战法加成, 连携数, 府数, 政策Lv, 夹击人数, 斗将, 建筑加成}
// metric: '攻军'|'防御'|'攻城'|'破城'
function calcCombatPower(unit, metric = '攻军') {
  const 基数 = 200 + (unit.统率 || 0) * 2
             + Math.min(SOLDIER_BONUS[soldierLv(unit.兵力) - 1], commandCap(unit.统率 || 0));
  const 士气系数 = 1 + (unit.士气 || 0) * 0.005;
  const f = FORMATIONS[unit.阵型] || FORMATIONS['鱼鳞'];
  const 阵型系数 = (f[metric] || 15) / 30;
  const 府系数 = 1 + (unit.府数 || 0) * 0.04;
  const 政策系数 = 1 + (unit.政策Lv || 0) * 0.02;
  const 连携系数 = 1 + (unit.连携数 || 0) * 0.10;
  const 个性加成 = clamp(sumPersonality(unit.个性) + (unit.敌方光环 || 0), -0.5, 0.5); // 正封顶50%，负允许
  const 个性系数 = 1 + 个性加成;
  const 战法系数 = 1 + clamp(unit.战法加成 || 0, 0, 0.5);   // 上限50%
  const 建筑系数 = 1 + clamp(unit.建筑加成 || 0, 0, 0.25);  // 上限25%
  const 夹击系数 = unit.斗将 ? 1 : (1 + (unit.夹击人数 || 0) / 12); // 斗将免疫
  return 基数 * 士气系数 * 阵型系数 * 府系数 * 政策系数 * 连携系数 * 个性系数 * 战法系数 * 建筑系数 * 夹击系数;
}

// ============ §2 战斗伤亡（自编） ============
// event: {attacker, defender, a_tactic?, d_tactic?, id?}
function resolveCombat(state, event, rng) {
  rng = rng || seededRandom(((state.回合 || 0) * 65536) + (event.id || 0));
  const A = state.部队 && state.部队[event.attacker];
  const D = state.部队 && state.部队[event.defender];
  if (!A || !D) return { state, log: { rejected: `武将不在场: ${event.attacker}/${event.defender}` } };

  const aTactic = TACTICS[event.a_tactic] || { 加成: 0, 伤害系数: 1.0 };
  const dTactic = TACTICS[event.d_tactic] || { 加成: 0, 伤害系数: 1.0 };
  const atkPower = calcCombatPower({ ...A, 战法加成: aTactic.加成 }, '攻军');
  const defPower = calcCombatPower({ ...D, 战法加成: dTactic.加成 }, '防御');

  const 抖动 = 0.85 + rng() * 0.3; // 0.85~1.15
  const 伤亡率 = clamp((atkPower - defPower) / defPower * 0.15, 0.02, 0.35) * aTactic.伤害系数 * 抖动;
  const def原兵 = D.兵力 || 0;
  const def伤亡 = Math.floor(def原兵 * 伤亡率);
  const def伤兵 = Math.floor(def伤亡 * 0.6); // 60%入伤兵池
  const atk反伤 = Math.floor(def伤亡 * (defPower / atkPower) * 0.5);
  const atk伤兵 = Math.floor(atk反伤 * 0.6);

  // 写回
  D.兵力 = Math.max(0, def原兵 - def伤亡);
  D.伤兵 = (D.伤兵 || 0) + def伤兵;
  D.士气 = clamp((D.士气 || 100) - def原兵 > 0 ? def伤亡 / def原兵 * 50 : 0, 0, 100);
  const atk原兵 = A.兵力 || 0;
  A.兵力 = Math.max(0, atk原兵 - atk反伤);
  A.伤兵 = (A.伤兵 || 0) + atk伤兵;
  A.士气 = clamp((A.士气 || 100) - (atk原兵 > 0 ? atk反伤 / atk原兵 * 50 : 0), 0, 100);

  const log = { type: 'combat', atkPower: Math.round(atkPower), defPower: Math.round(defPower),
    伤亡率: +伤亡率.toFixed(4), def伤亡, def伤兵, atk反伤, atk伤兵, 抖动: +抖动.toFixed(3) };
  state.日志 = state.日志 || []; state.日志.push(log);
  return { state, log };
}

// ============ §3 连携触发概率（自编，基于原版适性） ============
// 原版铁证: 连携只看适性 ☆◎OX, 不看相性/关系/特殊关系(契约5 §3)
// A: 主将名; partners: [{name, 适性}] 在场连携武将
function calcCoopTrigger(state, A, partners) {
  let p = 0.20; // 基础率
  for (const ptn of (partners || [])) {
    p += COOP_AFFINITY[ptn.适性] || 0;
  }
  return clamp(p, 0.05, 0.95);
}

// ============ §4 关系增减 关系值 -100~100（自编） ============
// 5 级分级(契约5 §4): 死敌≤-75 / 厌恶-74~-25 / 陌路-24~25 / 友好26~75 / 亲爱≥76
function relLevel(v) {
  if (v <= -75) return '死敌';
  if (v <= -25) return '厌恶';
  if (v < 26) return '陌路';
  if (v < 76) return '友好';
  return '亲爱';
}

function initRel(state, A, B, opts = {}) {
  const dist = affinityDist(state.相性?.[A], state.相性?.[B]);
  let rel = (1 - dist / 75) * 30;   // 中立基线0, 同相性+30, 对极0
  if (opts.亲爱) rel += 40;
  if (opts.厌恶) rel -= 50;
  if (opts.配偶) rel += 60;
  else if (opts.义兄弟) rel += 55;
  else if (opts.血亲) rel += 50;
  rel = clamp(Math.round(rel), -100, 100);
  state.关系 = state.关系 || {}; state.关系[relKey(A, B)] = rel;
  return rel;
}

function applyRelEvent(state, A, B, eventType, 性格修正 = 1) {
  const w = REL_EVENTS[eventType] ?? 0;
  const delta = Math.round(w * 性格修正);
  state.关系 = state.关系 || {};
  const k = relKey(A, B);
  state.关系[k] = clamp((state.关系[k] ?? 0) + delta, -100, 100);
  return { 关系值: state.关系[k], delta, 分级: relLevel(state.关系[k]) };
}

// ============ §5 钱粮增减 / 自动结算（自编） ============
// 每回合先 autoTick 再处理 LLM 事件（契约5 §6.2）
function autoTick(state) {
  const 季节 = monthSeason(state.月份);
  let 钱收入 = 0, 粮收入 = 0;
  for (const cname in (state.城市 || {})) {
    const c = state.城市[cname];
    钱收入 += (c.商业值 || 0) * (c.开发率 ?? 0.5) * ((c.人口 || 10000) / 10000);
    粮收入 += (c.农业值 || 0) * (c.开发率 ?? 0.5) * SEASON_GRAIN[季节];
  }
  钱收入 *= SEASON_MONEY[季节] * (1 + (state.商业政策 || 0));
  粮收入 *= (1 + (state.农业政策 || 0));

  let 兵力总计 = 0;
  for (const u in (state.部队 || {})) 兵力总计 += state.部队[u].兵力 || 0;
  const 钱消耗 = Math.ceil(兵力总计 / 1000 * 5);  // 每千兵 5 钱
  const 粮消耗 = Math.ceil(兵力总计 / 1000 * 50); // 每千兵 50 粮

  state.资源 = state.资源 || { 金: 0, 石: 0, 钱: 0, 匹: 0 };
  state.资源.钱 = Math.max(0, (state.资源.钱 || 0) + Math.round(钱收入) - 钱消耗);
  state.资源.石 = Math.max(0, (state.资源.石 || 0) + Math.round(粮收入) - 粮消耗);

  // 伤兵恢复（黄天 +20% / 医疗政策）
  for (const u in (state.部队 || {})) {
    const unit = state.部队[u];
    if (unit.伤兵 > 0) {
      const 恢复 = Math.floor(unit.伤兵 * 0.10 * (1 + (unit.医疗政策 || 0) + (unit.黄天 ? 0.2 : 0)));
      unit.伤兵 -= 恢复; unit.兵力 = (unit.兵力 || 0) + 恢复;
    }
  }

  // 关系值漂移（朝相性中位值 ±1/回合, 契约5 §4）
  if (state.关系 && state.相性) {
    for (const k in state.关系) {
      const [a, b] = k.split('|');
      const dist = affinityDist(state.相性[a], state.相性[b]);
      const mid = (1 - dist / 75) * 40 - 20;   // 同相性+20, 对极-20
      const cur = state.关系[k];
      state.关系[k] = clamp(cur + (cur < mid ? 1 : cur > mid ? -1 : 0), -100, 100);
    }
  }

  // 叛逃自主风险（契约5 §4A ②）：关系值<-50 且 相性dist>50 的部下，记风险日志(实际脱离由 defect 事件/LLM 处理)
  if (state.部队 && state.关系) {
    const rng2 = seededRandom((state.回合 || 0) * 7919 + 13);
    for (const 名 in state.部队) {
      const rel = state.关系[relKey(名, '主角')];
      if (typeof rel !== 'number' || rel >= -50) continue;
      const dist = affinityDist(state.相性?.[名], state.相性?.['主角']);
      if (dist <= 50) continue;
      const p = calcDefect(state, 名, '主角') * 0.2;
      if (rng2() < p) {
        state.日志.push({ type: 'defect_risk', 武将: 名, 概率: +p.toFixed(3), 关系值: rel, 相性距: dist });
      }
    }
  }

  state.回合 = (state.回合 || 0) + 1;
  state.月份 = ((state.月份 || 1) % 12) + 1;
  const log = { type: 'autotick', 季节, 钱收入: Math.round(钱收入), 粮收入: Math.round(粮收入), 钱消耗, 粮消耗 };
  state.日志 = state.日志 || []; state.日志.push(log);
  return { state, log };
}

// ============ §4A 登用与叛逃（自编, 契约5 §4A） ============
// 登用: 在野武将 -> 部下. 招募人魅力从 state.魅力[名] 取(adapter 填), 势力状况 ∈ [-1,1] 由 event 传
// sim core 只算概率+判定, 容器迁移(关系网->部下)由 adapter/engine 按 log.成功 处理
function calcHire(state, 招募人, 目标, 势力状况 = 0) {
  const dist = affinityDist(state.相性?.[招募人], state.相性?.[目标]);
  const 魅力 = state.魅力?.[招募人] ?? 50;
  let p = 0.30;                                          // 基础率
  p += (1 - dist / 75) * 0.30;                           // 相性接近
  p += ((魅力 - 50) / 100) * 0.30;                       // 招募人魅力
  p += Math.max(-1, Math.min(1, 势力状况)) * 0.15;       // 势力状况
  p = clamp(p, 0.05, 0.95);
  const 成功 = seededRandom(((state.回合 || 0) * 65537) + String(目标 || '').length)() < p;
  return { 概率: p, 成功 };
}

// 叛逃: 部下/太守脱离. 情义留位(TODO, 数据源未补), 当前用 相性+关系值+特殊关系 三项
function calcDefect(state, 武将, 主公) {
  const dist = affinityDist(state.相性?.[武将], state.相性?.[主公]);
  const rel = state.关系?.[relKey(武将, 主公)] ?? 0;
  const 特殊 = state.特殊关系?.[relKey(武将, 主公)] || [];
  let p = 0.10;                                          // 基础率
  p += (dist / 75) * 0.25;                               // 相性远离
  p += (Math.max(0, -rel) / 100) * 0.40;                 // 关系值恶化
  const 保护 = ['亲爱', '配偶', '义兄弟', '血亲', '父亲', '母亲'];
  if (特殊.some(r => 保护.includes(r))) p -= 0.30;        // 特殊关系保护
  return clamp(p, 0.01, 0.80);
}

// ============ §6 事件桥（6 类事件分发） ============
function processEvent(state, event) {
  const rng = seededRandom(((state.回合 || 0) * 65537) + (event.id || 0));
  switch (event.type) {
    case 'combat':   return resolveCombat(state, event, rng);
    case 'relation': {
      const r = applyRelEvent(state, event.A, event.B, event.eventType, event.性格修正);
      return { state, log: { type: 'relation', ...r } };
    }
    case 'recruit':  return recruit(state, event);
    case 'hire': {
      const r = calcHire(state, event.招募人, event.目标, event.势力状况 || 0);
      return { state, log: { type: 'hire', 招募人: event.招募人, 目标: event.目标, ...r } };
    }
    case 'defect': {
      const p = calcDefect(state, event.武将, event.主公);
      const 成功 = rng() < p;
      return { state, log: { type: 'defect', 武将: event.武将, 主公: event.主公, 概率: p, 成功 } };
    }
    case 'develop':  return develop(state, event);
    case 'diplomacy':return diplomacy(state, event);
    case 'intrigue': return intrigue(state, event, rng);
    default: return { state, log: { rejected: `未知事件类型: ${event.type}` } };
  }
}

// 征兵（契约5 §5）
function recruit(state, event) {
  const c = state.城市 && state.城市[event.city];
  if (!c) return { state, log: { rejected: `城市不存在: ${event.city}` } };
  const 征兵 = Math.floor((c.人口 || 0) * 0.08 * (1 + (event.政策 || 0)));
  const 钱消耗 = 征兵 * 10;
  if ((state.资源?.钱 || 0) < 钱消耗) return { state, log: { rejected: `钱不足: 需${钱消耗}有${state.资源?.钱 || 0}` } };
  c.人口 = Math.max(0, c.人口 - 征兵);
  state.资源.钱 -= 钱消耗;
  const u = state.部队 && state.部队[event.武将];
  if (u) u.兵力 = (u.兵力 || 0) + 征兵;
  const log = { type: 'recruit', city: event.city, 征兵, 钱消耗 };
  state.日志 = state.日志 || []; state.日志.push(log);
  return { state, log };
}

// 内政开发（契约5 §5）
function develop(state, event) {
  const c = state.城市 && state.城市[event.city];
  if (!c) return { state, log: { rejected: `城市不存在: ${event.city}` } };
  const 成本 = { 商: 200, 农: 200, 城墙: 300 }[event.项目] || 200;
  if ((state.资源?.钱 || 0) < 成本) return { state, log: { rejected: '钱不足' } };
  state.资源.钱 -= 成本;
  if (event.项目 === '商') c.商业值 = (c.商业值 || 0) + 50;
  if (event.项目 === '农') c.农业值 = (c.农业值 || 0) + 50;
  if (event.项目 === '城墙') c.开发率 = clamp((c.开发率 ?? 0.5) + 0.05, 0, 1);
  const log = { type: 'develop', city: event.city, 项目: event.项目, 成本 };
  state.日志 = state.日志 || []; state.日志.push(log);
  return { state, log };
}

// 外交（demo 骨架，留扩展）
function diplomacy(state, event) {
  const log = { type: 'diplomacy', 动作: event.动作, 从: event.从, 至: event.至, 结果: '生效' };
  state.日志 = state.日志 || []; state.日志.push(log);
  return { state, log };
}

// 计略（demo 骨架，留扩展）
function intrigue(state, event, rng) {
  const 成功 = rng() < (event.成功率 ?? 0.5);
  const log = { type: 'intrigue', 计略: event.计略, 施计: event.施计, 目标: event.目标, 成功 };
  state.日志 = state.日志 || []; state.日志.push(log);
  return { state, log };
}

// ============ 导出（ESM，零依赖，可移植） ============
export {
  SOLDIER_BONUS, COMMAND_CAP, FORMATIONS, PERSONALITY, TACTICS,
  COOP_AFFINITY, REL_EVENTS, SEASON_MONEY, SEASON_GRAIN,
  clamp, soldierLv, commandCap, seededRandom, sumPersonality, monthSeason, relKey, affinityDist,
  calcCombatPower, resolveCombat, calcCoopTrigger,
  initRel, applyRelEvent, relLevel, calcHire, calcDefect, autoTick, processEvent,
};
