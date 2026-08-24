/// <reference types="node" />

import { createInitialState } from './initialState';
import { applyPatch, validatePatch, type JsonPatch } from './patch';

const completeOfficer = {
  姓名: '赵云',
  年龄: 35,
  官职: '白耳兵统领',
  职务: '前锋',
  武将能力: {
    主义: '王道',
    五维: { 统率: 85, 武力: 96, 智力: 75, 政治: 65, 魅力: 88 },
    阵型: { 鱼鳞: 'A' },
  },
  忠诚: 70,
  好感: 10,
  评价: '沉毅果敢',
};

const completeTask = {
  任务类型: '军务',
  难度: '中',
  状态: '进行中',
  描述: '护送粮队入城',
  发布人: '主簿',
  发布地点: '南皮',
  当前阶段: '整备车马',
  进度: '0/1',
  截止时间: '本月',
  奖励: '军粮',
  惩罚: '守军缺粮',
};

const completeEvent = {
  时间: '184年2月',
  地点: '南皮',
  类型: '军情',
  参与者: '赵云、守军',
  摘要: '赵云率轻骑护粮入城',
  影响: '守军补给暂稳',
  后续钩子: '追查劫粮者',
  重要度: '重要',
  更新时间: '184-02-01',
};

const checks: Array<[string, boolean, string?]> = [];
const check = (name: string, passed: boolean, detail = '') => checks.push([name, passed, detail]);

const initial = createInitialState();

const scriptResult = applyPatch(initial, [
  { op: 'replace', path: '/经济/储备_金', value: 300 },
  { op: 'replace', path: '/基础信息/月份', value: 3 },
]);
check('script 可结算确定性字段', scriptResult.applied === 2 && scriptResult.newState.经济.储备_金 === 300 && scriptResult.newState.基础信息.月份 === 3);

const clampedValue = applyPatch(initial, [{ op: 'replace', path: '/基础信息/月份', value: 99 }]);
check('Schema 不得钳制坏值后伪装成功', clampedValue.applied === 0 && clampedValue.newState === initial && clampedValue.errors.some((error) => error.includes('改写')));

const strippedField = applyPatch(initial, [{ op: 'add', path: '/主角/未登记字段', value: '越界' }]);
check('Schema 静默丢字段时整批回滚', strippedField.applied === 0 && strippedField.newState === initial && strippedField.errors.some((error) => error.includes('丢弃')));

const invalidContainer = applyPatch(initial, [{ op: 'replace', path: '/不存在/x', value: 1 }]);
check('非法容器整批回滚', invalidContainer.applied === 0 && invalidContainer.newState === initial && invalidContainer.errors.length > 0);

const mixed = applyPatch(initial, [
  { op: 'replace', path: '/主角/姓名', value: '曹操' },
  { op: 'replace', path: '/不存在/x', value: 1 },
]);
check('合法与非法混合不半提交', mixed.applied === 0 && mixed.newState === initial && initial.主角.姓名 === '待设定');

const forbiddenLlm: JsonPatch[] = [
  { op: 'replace', path: '/经济/储备_金', value: 9999 },
  { op: 'replace', path: '/基础信息/月份', value: 12 },
  { op: 'replace', path: '/属地/洛阳/开发率', value: 1 },
];
const forbiddenErrors = validatePatch(initial, forbiddenLlm, { actor: 'llm' });
check('LLM 禁止钱粮、时间与开发率', forbiddenErrors.length === 3, `errors=${forbiddenErrors.length}`);

const narrativeBatch = applyPatch(initial, [
  { op: 'add', path: '/人际/部下/赵云', value: completeOfficer },
  { op: 'add', path: '/任务/护粮入城', value: completeTask },
  { op: 'add', path: '/事件/ev_184_02_01', value: completeEvent },
], { actor: 'llm' });
check(
  'LLM 可原子新增完整人物、任务、事件',
  narrativeBatch.applied === 3
    && narrativeBatch.newState.人际.部下.赵云.武将能力.五维.武力 === 96
    && narrativeBatch.newState.任务.护粮入城.状态 === '进行中'
    && narrativeBatch.newState.事件.ev_184_02_01.类型 === '军情',
  narrativeBatch.errors.join(' | '),
);

const partialOfficer = applyPatch(initial, [
  { op: 'add', path: '/人际/部下/赵云', value: { 姓名: '赵云' } },
], { actor: 'llm' });
check('LLM 新人物缺字段时拒绝整批', partialOfficer.applied === 0 && partialOfficer.newState === initial && partialOfficer.errors.some((error) => error.includes('缺少')));

const badFormation = applyPatch(initial, [
  { op: 'add', path: '/人际/部下/赵云', value: { ...completeOfficer, 武将能力: { ...completeOfficer.武将能力, 阵型: { 鱼鳞: 'C' } } } },
], { actor: 'llm' });
check('嵌套阵型 C 被严格拒绝', badFormation.applied === 0 && badFormation.newState === initial && badFormation.errors.some((error) => error.includes('A/B')));

const unknownEventField = applyPatch(initial, [
  { op: 'add', path: '/事件/ev_unknown', value: { ...completeEvent, 模型私货: '不应进入状态' } },
], { actor: 'llm' });
check('LLM 动态记录未知字段被拒绝', unknownEventField.applied === 0 && unknownEventField.errors.some((error) => error.includes('未知字段')));

const moveSourceDenied = applyPatch(initial, [
  { op: 'move', from: '/经济/储备_金', path: '/事件/ev_stolen' },
], { actor: 'llm' });
check('move.from 同样经过权限校验', moveSourceDenied.applied === 0 && moveSourceDenied.newState === initial && moveSourceDenied.errors.some((error) => error.includes('越权读取')));

const schemaFailure = applyPatch(initial, [
  { op: 'replace', path: '/基础信息/当前危机', value: { 非法: true } },
], { actor: 'llm' });
check('最终 Schema 失败则回滚', schemaFailure.applied === 0 && schemaFailure.newState === initial && schemaFailure.errors.some((error) => error.startsWith('Schema')));

check('所有失败路径均保持原 state 不变', initial.基础信息.月份 === 2 && initial.经济.储备_金 === 0 && Object.keys(initial.人际.部下).length === 0);

let failures = 0;
for (const [name, passed, detail] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name, detail ?? '');
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
