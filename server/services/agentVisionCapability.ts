import { z } from 'zod';

export const AgentVisionCapabilitySchema = z.object({
  configured: z.boolean(),
  supportsImages: z.boolean(),
  provider: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  protocol: z.literal('openai-chat-completions-image-url').optional(),
  status: z.enum(['not-configured', 'capability-not-declared', 'protocol-not-declared', 'ready']),
  reason: z.string().min(1).max(240),
});
export type AgentVisionCapability = z.infer<typeof AgentVisionCapabilitySchema>;

export type AgentVisionConfig = {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  supportsImages?: boolean;
  provider?: string;
  protocol?: string;
};

/**
 * Reports declared capability only. It deliberately does not probe an
 * upstream model, upload an image, or infer support from a model name.
 */
export function resolveAgentVisionCapability(config: AgentVisionConfig): AgentVisionCapability {
  const configured = Boolean(config.apiKey?.trim() && config.baseUrl?.trim() && config.model?.trim());
  if (!configured) {
    return AgentVisionCapabilitySchema.parse({
      configured: false,
      supportsImages: false,
      status: 'not-configured',
      reason: '视觉模型未配置，当前图片只保留在浏览器会话中。',
    });
  }
  if (config.supportsImages !== true) {
    return AgentVisionCapabilitySchema.parse({
      configured: true,
      supportsImages: false,
      provider: config.provider,
      model: config.model,
      status: 'capability-not-declared',
      reason: '已配置模型，但未显式声明图片输入能力；不会发送图片。',
    });
  }
  if (config.protocol !== 'openai-chat-completions-image-url') {
    return AgentVisionCapabilitySchema.parse({
      configured: true,
      supportsImages: false,
      provider: config.provider,
      model: config.model,
      status: 'protocol-not-declared',
      reason: '已声明图片能力，但未声明已核验的图片请求协议；不会发送图片。',
    });
  }
  return AgentVisionCapabilitySchema.parse({
    configured: true,
    supportsImages: true,
    provider: config.provider,
    model: config.model,
    protocol: config.protocol,
    status: 'ready',
    reason: '已声明图片输入能力；仍需独立视觉请求与观察结果校验。',
  });
}
