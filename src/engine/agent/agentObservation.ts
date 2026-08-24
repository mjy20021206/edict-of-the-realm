import { z } from 'zod';
import { AgentAttachmentSchema, type AgentAttachment } from './agentContracts';

export const ObservationCandidateSchema = z.object({
  kind: z.enum(['person', 'place', 'text', 'unknown']),
  label: z.string().min(1).max(160),
  confidence: z.number().min(0).max(1),
  evidence: z.string().min(1).max(400),
  uncertainties: z.array(z.string().min(1).max(180)).max(8),
});
export type ObservationCandidate = z.infer<typeof ObservationCandidateSchema>;

export const ObservationTraceSchema = z.object({
  attemptId: z.string().min(1),
  stage: z.enum(['local-degraded', 'model-completed', 'model-failed']),
  modelStatus: z.enum(['not-configured', 'completed', 'failed']),
  attachmentRetention: z.literal('browser-session'),
  completionReason: z.string().min(1).max(240),
  stateWrite: z.literal('forbidden'),
});
export type ObservationTrace = z.infer<typeof ObservationTraceSchema>;

export const AgentObservationSchema = z.object({
  observationId: z.string().min(1),
  attachment: AgentAttachmentSchema,
  status: z.enum(['ready', 'degraded', 'rejected']),
  candidates: z.array(ObservationCandidateSchema).max(12),
  warnings: z.array(z.string().min(1).max(240)).max(8),
  stateWrite: z.literal('forbidden'),
  model: z.string().min(1).optional(),
  trace: ObservationTraceSchema,
});
export type AgentObservation = z.infer<typeof AgentObservationSchema>;

/**
 * Safe local probe: without a vision model, an image remains an attachment.
 * It may be shown to the user, but it cannot become a person/place/fact.
 */
export function createDegradedImageObservation(input: AgentAttachment): AgentObservation {
  const attachment = AgentAttachmentSchema.parse(input);
  if (attachment.mediaType !== 'image') {
    return AgentObservationSchema.parse({
      observationId: `observation-${attachment.id}`,
      attachment,
      status: 'rejected',
      candidates: [],
      warnings: ['当前观察器只接受图片附件。'],
      stateWrite: 'forbidden',
      trace: {
        attemptId: `observation-${attachment.id}`,
        stage: 'local-degraded',
        modelStatus: 'not-configured',
        attachmentRetention: 'browser-session',
        completionReason: 'unsupported-attachment',
        stateWrite: 'forbidden',
      },
    });
  }
  return AgentObservationSchema.parse({
    observationId: `observation-${attachment.id}`,
    attachment,
    status: 'degraded',
    candidates: [{ kind: 'unknown', label: '待视觉模型观察的图片', confidence: 0, evidence: '当前环境未配置视觉模型，未对图片内容作判断。', uncertainties: ['人物、地点和文字均未识别'] }],
    warnings: ['视觉模型未配置：图片不会自动写入人物、地点、变量或存档。'],
    stateWrite: 'forbidden',
    trace: {
      attemptId: `observation-${attachment.id}`,
      stage: 'local-degraded',
      modelStatus: 'not-configured',
      attachmentRetention: 'browser-session',
      completionReason: 'vision-model-unconfigured',
      stateWrite: 'forbidden',
    },
  });
}
