/// <reference types="node" />

import { createNewGameState, type CharacterSetup } from './newGame';
import { projectGameState } from './stateProjection';

const setup: CharacterSetup = {
  剧本ID: '184',
  姓名: '张角',
  性别: '男',
  年龄: 44,
  身份类型: '君主',
  阵营: '张角',
  所在地域: '南皮',
  据点: ['南皮', '许昌'],
  武将数: 21,
  主义: '我道',
  五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 },
  初始危机: '黄巾起事，八州响应。',
};

const golden = `【当前状态·game-state.v1】
时空：184年2月1日（冬）｜剧本 184
危机：黄巾起事，八州响应。
主角：张角｜44岁｜君主｜主公｜阵营 张角｜所在地 南皮
能力：统86 武25 智88 政80 魅98｜主义 我道
势力：张角｜领袖 张角｜态势 黄巾起事，八州响应。｜评价 中立
外交·何进：中立｜关系 0｜盟约 0月｜尚未往来
外交·孙坚：中立｜关系 0｜盟约 0月｜尚未往来
外交·公孙瓒：中立｜关系 0｜盟约 0月｜尚未往来
外交·董卓：中立｜关系 0｜盟约 0月｜尚未往来
外交·丁原：中立｜关系 0｜盟约 0月｜尚未往来
外交·刘焉：中立｜关系 0｜盟约 0月｜尚未往来
资源：金1000 石2000 钱0 匹0｜市井平稳
部队·本部：6300人｜主将 张角｜驻 南皮｜士气 平稳｜补给 充足
当前可执行军务：整编（金 40）；补给（石 210）；训练（金 65）；出征准备（金 20 · 石 315）
属地·南皮：归属 张角｜商业 500｜开发 50%｜动向 无
属地·许昌：归属 张角｜商业 500｜开发 50%｜动向 无
部下·张宝：部将｜忠诚 85｜好感 45｜评价 开局核心部将
部下·张梁：部将｜忠诚 85｜好感 45｜评价 开局核心部将
任务·主线_立足：待接受｜整顿军府｜进度 0/2｜稳定南皮局势，完成两项军府行动。
任务·军务_整军待发：待接受｜校点本部｜进度 0/3｜完成三项本部战备军令，使军械、训练与辎重足以支撑出征。
任务·军务_编制先锋：待接受｜筹建先锋｜进度 0/2｜从本部分编一支新部队，并任命一名主将。`;

const state = createNewGameState(setup);
const projection = projectGameState(state);
const checks: Array<[string, boolean, string?]> = [];
checks.push(['golden trace 完全一致', projection.text === golden, projection.text]);
checks.push(['投影版本固定', projection.version === 'game-state.v1']);
checks.push(['内部汇总字段不进入文本', !projection.text.includes('_人口') && !projection.text.includes('_总产量')]);
checks.push(['included paths 不含脚本私有字段', projection.includedPaths.every((path) => !path.split('/').some((segment) => segment.startsWith('_')))]);
checks.push(['相同状态投影稳定', projectGameState(state).text === projection.text]);
checks.push(['投影公开行动但不泄露钩子', projection.text.includes('当前可执行军务') && !projection.text.includes('military:')]);

const crowded = structuredClone(state) as any;
for (let index = 0; index < 20; index += 1) {
  crowded.人际.关系网[`人物${index}`] = { 姓名: `人物${index}`, 所在: '冀州', 好感: index, 阶段: '初识', 评价: '观望' };
  crowded.任务[`任务${index}`] = { 状态: '进行中', 当前阶段: '筹备', 进度: `${index}/20`, 描述: '整顿州郡并察访民情' };
  crowded.事件[`事件${index}`] = { 时间: '184年2月', 地点: '南皮', 摘要: `军情${index}`, 影响: '局势变化' };
}
const constrained = projectGameState(crowded, { maxEstimatedTokens: 256 });
checks.push(['超预算动态集合被裁剪', constrained.omitted.relationships > 0 && constrained.omitted.tasks > 0 && constrained.omitted.events > 0]);
checks.push(['裁剪后不超过预算', constrained.estimatedTokens <= 256, `tokens=${constrained.estimatedTokens}`]);

let failures = 0;
for (const [name, passed, detail] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name, passed ? '' : detail ?? '');
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
