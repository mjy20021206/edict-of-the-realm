// separateContent.ts · 分离正文与 UpdateVariable 块
// LLM 输出格式：正文叙述 + 末尾可选的 <UpdateVariable> 块
// 本函数把两者分开，并从 <JSONPatch> 块解析出 JsonPatch[]
//
// 两种模式：
//   A 直接解析（默认）：LLM 输出含 <UpdateVariable> 标签，本函数提取
//   B 额外模型解析（stateWriteback）：LLM 只产正文，变量由另一调用单独产（Day5）

import type { JsonPatch } from '../state/patch';

export interface SeparatedContent {
  narrative: string;      // 正文叙述（给玩家看）
  updateBlock: string;    // UpdateVariable 原始内容（含 analysis + JSONPatch），无则为空
  patches: JsonPatch[];   // 解析出的 patch 数组
  analysis: string;       // analysis 文本（变更说明）
}

// 正则：匹配 <UpdateVariable>...</UpdateVariable> 块（大小写不敏感）
const UV_RE = /<UpdateVariable>\s*([\s\S]*?)\s*<\/UpdateVariable>/i;
const ANALYSIS_RE = /<analysis>\s*([\s\S]*?)\s*<\/analysis>/i;
const PATCH_RE = /<JSONPatch>\s*([\s\S]*?)\s*<\/JSONPatch>/i;

export function separateContent(raw: string): SeparatedContent {
  const uvMatch = raw.match(UV_RE);
  if (!uvMatch) {
    // 无 UpdateVariable 块：纯正文（模式 B 或 LLM 没产变量更新）
    return { narrative: raw.trim(), updateBlock: '', patches: [], analysis: '' };
  }

  const block = uvMatch[1];
  // 从原文移除 UpdateVariable 块，剩下的就是正文
  const narrative = raw.replace(UV_RE, '').trim();

  const analysisMatch = block.match(ANALYSIS_RE);
  const analysis = analysisMatch ? analysisMatch[1].trim() : '';

  // 解析 JSONPatch 块
  let patches: JsonPatch[] = [];
  const patchMatch = block.match(PATCH_RE);
  if (patchMatch) {
    try {
      const parsed = JSON.parse(patchMatch[1].trim());
      if (Array.isArray(parsed)) {
        patches = parsed.filter(isValidPatch);
      }
    } catch {
      // JSON 解析失败：patches 留空，上层可决定是否重试（模式 B）
    }
  }

  return { narrative, updateBlock: block.trim(), patches, analysis };
}

// 校验单个 patch 结构：必须有合法 op + string path
function isValidPatch(p: unknown): p is JsonPatch {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return ['replace', 'add', 'remove', 'move'].includes(o.op as string)
    && typeof o.path === 'string';
}
