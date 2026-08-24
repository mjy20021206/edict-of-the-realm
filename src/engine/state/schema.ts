// schema.ts · 12 容器状态 Schema（zod）
// 从 源/scripts/schema.js 转 TS：去 CDN import / $() 注册 / _.clamp，用 npm zod
// 12 容器对齐 契约/1_State_变量系统.md

import { z } from 'zod';

// ============ 辅助函数 ============
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function cloneData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}
function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// 宽松字符串：undefined/null/'' -> fallback
const LooseString = (fallback = '') =>
  z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? fallback : String(v)),
    z.string(),
  ).default(fallback);

// 钳制整数：coerce -> clamp(min,max)，undefined -> def
const ClampedInt = (min: number, max: number, def = 0) =>
  z.coerce
    .number()
    .transform((v) => clamp(v, min, max))
    .default(def);

// ============ 可复用子 schema ============
// 武将能力模板（容器3）-- 主角(顶层)、部下(容器10.部下)、关系网(容器10.关系网)各嵌套一份
const 武将能力Schema = z
  .object({
    主义: z.enum(['王道', '霸道', '我道', '割据', '名利', '礼教']).default('割据'),
    政策: z
      .object({
        名: z.string().default(''),
        Lv: ClampedInt(1, 10, 1),
      })
      .passthrough()
      .default({}),
    五维: z
      .object({
        统率: ClampedInt(0, 100, 50),
        武力: ClampedInt(0, 100, 50),
        智力: ClampedInt(0, 100, 50),
        政治: ClampedInt(0, 100, 50),
        魅力: ClampedInt(0, 100, 50),
      })
      .default({}),
    个性: z
      .array(
        z
          .object({
            名称: z.string().default(''),
            颜色: z.enum(['金', '蓝', '红']).default('蓝'),
            效果描述: z.string().default(''),
          })
          .passthrough()
          .default({}),
      )
      .default([]),
    战法: z
      .array(
        z
          .object({
            名称: z.string().default(''),
            类型: z.enum(['攻击', '远程', '防御', '压制', '计略', '兵器', '船']).default('攻击'),
            效果描述: z.string().default(''),
          })
          .passthrough()
          .default({}),
      )
      .default([]),
    阵型: z.record(z.string(), z.enum(['A', 'B', 'C', 'D']).default('C')).default({}),
    成长: z
      .object({
        经验: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
        等级: ClampedInt(1, Number.MAX_SAFE_INTEGER, 1),
      })
      .default({}),
    健康: z
      .object({
        健康: ClampedInt(0, 100, 100),
      })
      .default({}),
    相性: ClampedInt(0, 150, 75), // san14 相性 0-150, 75=中立
  })
  .default({});

// ============ normalizeRoot 预处理 ============
function normalizeRoot(raw: unknown): unknown {
  const root = cloneData(raw);
  if (!isPlainObject(root)) return raw;
  return root;
}

// ============ 顶层 12 容器 schema ============
export const Schema = z.preprocess(
  normalizeRoot,
  z
    .object({
      // 容器1 基础信息
      基础信息: z
        .object({
          年份: ClampedInt(184, 280, 184),
          月份: ClampedInt(1, 12, 2),
          日期: ClampedInt(1, 31, 1),
          年号_名称: z.string().default('中平'),
          年号_纪年: z.string().default('元年'),
          标题: z.string().default('黄巾之乱'),
          剧本ID: z.string().default('184黄巾'),
          时代大势: z.string().default('天下大势，分久必合，合久必分。'),
          当前危机: z.string().default('暂无'),
          天象: z.string().default('星象平正'),
          童谣: z.string().default('暂无'),
        })
        .default({}),

      // 容器2 主角
      主角: z
        .object({
          姓名: z.string().default('待设定'),
          性别: z.enum(['男', '女']).default('男'),
          表字: z.string().default('无'),
          年龄: ClampedInt(1, 120, 20),
          官职: z.string().default('白丁'),
          阵营: z.string().default('无'),
          出身阶级: z.string().default('平民'),
          所在地域: z.string().default('未知'),
          身份类型: z.enum(['君主', '武将', '自定义']).default('自定义'),
          声誉_标题: z
            .enum([
              '遗臭斧钺', '万夫所指', '衣冠枭獍', '郡望蒙羞', '乡论所鄙',
              '里闾称善', '州郡驰名', '海内仰德', '冠冕群伦', '竹帛垂勋',
            ])
            .default('里闾称善'),
          声誉_描述: z.string().default(''),
          禀赋: z
            .record(
              z.string(),
              z
                .object({
                  加成: z.string().default(''),
                  描述: z.string().default(''),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
          功绩: z.record(z.string(), z.string().default('')).default({}),
          称号: z.record(z.string(), z.string().default('')).default({}),
        })
        .default({}),

      // 容器3 武将能力（主角的）
      武将能力: 武将能力Schema,

      // 容器4 经济
      经济: z
        .object({
          储备_金: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
          储备_石: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
          储备_钱: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
          储备_匹: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
          钱价: LooseString('谷石三百钱'),
          米价: LooseString('粟三百钱/斛'),
          经济动态: LooseString('市井平稳'),
          资产明细: z
            .record(
              z.string(),
              z
                .object({
                  结算周期: z.string().default(''),
                  收入: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                  支出: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                  类型: z.string().default(''),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
        })
        .default({}),

      // 容器5 势力
      势力: z
        .object({
          阵营名: z.string().default('无'),
          阵营领袖: z.string().default('无'),
          阵营类型: z.string().default('军阀'),
          阵营颜色: z.string().default('#888888'),
          阵营动态: z.string().default('按兵不动'),
          本阵营评价: z.string().default('中立'),
          阵营仓储: z
            .object({
              金: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              石: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              钱: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              匹: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
            })
            .default({}),
          外部阵营评价: z.record(z.string(), z.string().default('')).default({}),
          外交关系: z.record(z.string(), z.object({
            关系值: ClampedInt(-100, 100, 0),
            状态: z.enum(['敌对', '警戒', '中立', '友好', '同盟']).default('中立'),
            盟约剩余月数: ClampedInt(0, 120, 0),
            最近往来: z.string().default(''),
          }).default({})).default({}),
        })
        .default({}),

      // 容器6 军事
      军事: z
        .object({
          兵马: z
            .record(
              z.string(),
              z
                .object({
                  数量: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                  驻地: z.string().default(''),
                  主将: z.string().default(''),
                  忠诚状况: z.string().default(''),
                  补给状态: z.string().default(''),
                  士气: z.string().default(''),
                  训练: z.string().default(''),
                  装备: z.string().default(''),
                  兵马动态: z.string().default(''),
                  说明: z.string().default(''),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
        })
        .default({}),

      // 容器7 家族
      家族: z
        .object({
          概况: z
            .object({
              家族名: z.string().default(''),
              等级: z.string().default(''),
              领袖: z.string().default(''),
              动态: z.string().default(''),
            })
            .default({}),
          家族子弟: z
            .record(
              z.string(),
              z
                .object({
                  姓名: z.string().default(''),
                  年龄: ClampedInt(0, 120, 0),
                  出身: z.string().default(''),
                  关系: z.string().default(''),
                  动态: z.string().default(''),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
        })
        .default({}),

      // 容器8 内宅
      内宅: z
        .object({
          婚配: z
            .record(
              z.string(),
              z
                .object({
                  对象: z.string().default(''),
                  阵营: z.string().default(''),
                  性质: z.enum(['正室', '侧室', '联姻']).default('正室'),
                  好感: ClampedInt(-100, 100, 0),
                  政治目的: z.string().default(''),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
          子嗣动向: z.string().default('健康成长'),
          子嗣: z
            .record(
              z.string(),
              z
                .object({
                  姓名: z.string().default(''),
                  年龄: ClampedInt(0, 120, 0),
                  所出: z.string().default(''),
                  好感: ClampedInt(-100, 100, 0),
                  职位: z.string().default(''),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
        })
        .default({}),

      // 容器9 属地（州->郡两级，_ 前缀字段 script 汇总不暴露 LLM）
      属地: z
        .record(
          z.string(),
          z
            .object({
              _户数: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              _人口: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              _耕地面积: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              _亩产: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              _总产量: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
              商业值: ClampedInt(0, Number.MAX_SAFE_INTEGER, 500),
              开发率: z.coerce.number().transform((v) => clamp(v, 0, 1)).default(0.5),
              动向: z.string().default(''),
              归属阵营: z.string().default(''),
              郡: z
                .record(
                  z.string(),
                  z
                    .object({
                      户数: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                      人口: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                      耕地面积: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                      亩产: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                      总产量: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                      动向: z.string().default(''),
                      归属阵营: z.string().default(''),
                    })
                    .passthrough()
                    .default({}),
                )
                .default({}),
            })
            .passthrough()
            .default({}),
        )
        .default({}),

      // 容器10 人际（关系网 + 部下，各嵌套武将能力模板）
      人际: z
        .object({
          关系网: z
            .record(
              z.string(),
              z
                .object({
                  姓名: z.string().default(''),
                  性别: z.enum(['男', '女']).default('男'),
                  年龄: ClampedInt(0, 120, 20),
                  所在: z.string().default(''),
                  武将能力: 武将能力Schema,
                  好感: ClampedInt(-100, 100, 0),
                  连携适性: z.enum(['☆', '◎', 'O', 'X']).default('X'),
                  特殊关系: z.array(z.enum(['配偶', '义兄弟', '父亲', '母亲', '亲爱', '厌恶'])).default([]),
                  评价: z.string().default(''),
                  阶段: z.string().default(''),
                  招募状态: z.enum(['在野', '已招募']).default('在野'),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
          部下: z
            .record(
              z.string(),
              z
                .object({
                  姓名: z.string().default(''),
                  性别: z.enum(['男', '女']).default('男'),
                  年龄: ClampedInt(0, 120, 20),
                  官职: z.string().default(''),
                  职务: z.string().default(''),
                  武将能力: 武将能力Schema,
                  忠诚: ClampedInt(0, 100, 50),
                  好感: ClampedInt(-100, 100, 0),
                  连携适性: z.enum(['☆', '◎', 'O', 'X']).default('X'),
                  特殊关系: z.array(z.enum(['配偶', '义兄弟', '父亲', '母亲', '亲爱', '厌恶'])).default([]),
                  评价: z.string().default(''),
                })
                .passthrough()
                .default({}),
            )
            .default({}),
        })
        .default({}),

      // 容器11 任务
      任务: z
        .record(
          z.string(),
          z
            .object({
              任务类型: z.string().default(''),
              难度: z.string().default(''),
              状态: z.string().default(''),
              描述: z.string().default(''),
              发布人: z.string().default(''),
              发布地点: z.string().default(''),
              当前阶段: z.string().default(''),
              进度: z.string().default(''),
              截止时间: z.string().default(''),
              奖励: z.string().default(''),
              惩罚: z.string().default(''),
              // 本地规则拥有；LLM 不可直接写入目标、进度或奖励数值。
              _规则: z
                .object({
                  目标: ClampedInt(1, 99, 1),
                  当前: ClampedInt(0, 99, 0),
                  奖励_金: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                  奖励_石: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                  奖励_钱: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                  奖励_匹: ClampedInt(0, Number.MAX_SAFE_INTEGER, 0),
                  推进钩子: z.array(z.string()).default([]),
                  期限月数: ClampedInt(0, 99, 0),
                  剩余月数: ClampedInt(0, 99, 0),
                  已结算: z.boolean().default(false),
                })
                .default({}),
            })
            .passthrough()
            .default({}),
        )
        .default({}),

      // 容器12 事件（取右20防无限增长）
      事件: z
        .record(
          z.string(),
          z
            .object({
              时间: z.string().default(''),
              地点: z.string().default(''),
              类型: z.string().default(''),
              参与者: z.string().default(''),
              摘要: z.string().default(''),
              影响: z.string().default(''),
              后续钩子: z.string().default(''),
              重要度: z.string().default(''),
              更新时间: z.string().default(''),
            })
            .passthrough()
            .default({}),
        )
        .default({}),
    })
    .passthrough(),
);

// 推断类型（供其他模块用）
export type GameState = z.infer<typeof Schema>;
