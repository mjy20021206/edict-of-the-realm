/// <reference types="node" />
import { createNewGameState, type CharacterSetup } from './state/newGame';
import { resolveDiplomacyAction } from './diplomacyActions';
const setup: CharacterSetup = { 剧本ID:'184',姓名:'张角',性别:'男',年龄:44,身份类型:'君主',阵营:'张角',所在地域:'南皮',据点:['南皮'],武将数:21,主义:'我道',五维:{统率:86,武力:25,智力:88,政治:80,魅力:98},初始危机:'黄巾起事' };
let state = createNewGameState(setup);
const checks: Array<[string,boolean]> = [];
const envoy = resolveDiplomacyAction(state,'何进','envoy');
checks.push(['遣使扣金并升关系',envoy.ok && envoy.newState.经济.储备_金===970 && envoy.newState.势力.外交关系.何进.关系值===10]);
const gift = resolveDiplomacyAction(envoy.newState,'何进','gift');
checks.push(['馈赠扣粮并升关系',gift.ok && gift.newState.经济.储备_石===1700 && gift.newState.势力.外交关系.何进.关系值===30]);
state = gift.newState;
state.势力.外交关系.何进.关系值=50; state.势力.外交关系.何进.状态='友好';
const ally=resolveDiplomacyAction(state,'何进','alliance');
checks.push(['友好后结盟十二月',ally.ok && ally.newState.势力.外交关系.何进.状态==='同盟' && ally.newState.势力.外交关系.何进.盟约剩余月数===12]);
const broken=resolveDiplomacyAction(ally.newState,'何进','breakAlliance');
checks.push(['毁盟转为警戒',broken.ok && broken.newState.势力.外交关系.何进.状态==='警戒']);
const invalid=resolveDiplomacyAction(state,'不存在','envoy');
checks.push(['无效势力不改状态',!invalid.ok && invalid.newState===state]);
let failures=0; for(const [name,passed] of checks){console.log(passed?'PASS':'FAIL',name);if(!passed)failures++;} console.log(`\n${checks.length-failures} pass, ${failures} fail`); process.exit(failures?1:0);
