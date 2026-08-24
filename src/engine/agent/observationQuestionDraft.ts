import type { AgentObservation } from './agentObservation';

export type ObservationQuestionDraft =
  | { status: 'available'; question: string }
  | { status: 'blocked'; reason: string };

/** Turns verified observation candidates into an editable question, never facts. */
export function createObservationQuestionDraft(observation: AgentObservation): ObservationQuestionDraft {
  if (observation.status !== 'ready') {
    return { status: 'blocked', reason: '视觉观察尚未由真实模型完成，不能转为军师问题。' };
  }
  const candidates = observation.candidates.filter((candidate) => candidate.confidence >= 0.6).slice(0, 4);
  if (!candidates.length) {
    return { status: 'blocked', reason: '观察候选置信度不足，不能作为军师问题线索。' };
  }
  const clues = candidates.map((candidate) => `- ${candidate.kind}：${candidate.label}（置信度 ${Math.round(candidate.confidence * 100)}%，证据：${candidate.evidence}）`).join('\n');
  return {
    status: 'available',
    question: `请将下列图片观察候选仅作为待核验线索，结合当前周目状态给出建议；不要把它们直接视为游戏事实：\n${clues}`,
  };
}
