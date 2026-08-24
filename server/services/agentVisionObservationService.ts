import { createHash } from 'node:crypto';
import { z } from 'zod';

export const MAX_VISION_IMAGE_BYTES = 8 * 1024 * 1024;
export const SUPPORTED_VISION_MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

const VisionObservationRequestSchema = z.object({
  attemptId: z.string().min(1).max(160),
  attachmentId: z.string().min(1).max(160),
  dataUrl: z.string().min(1).max(12_000_000),
});

export const VisionObservationCandidateSchema = z.object({
  kind: z.enum(['person', 'place', 'text', 'unknown']),
  label: z.string().min(1).max(160),
  confidence: z.number().min(0).max(1),
  evidence: z.string().min(1).max(400),
  uncertainties: z.array(z.string().min(1).max(180)).max(8),
});
export type VisionObservationCandidate = z.infer<typeof VisionObservationCandidateSchema>;

export const VisionObservationTraceSchema = z.object({
  attemptId: z.string().min(1),
  stage: z.enum(['mock-completed', 'rejected', 'cancelled', 'failed']),
  provider: z.literal('mock'),
  attachmentId: z.string().min(1),
  mediaType: z.enum(SUPPORTED_VISION_MEDIA_TYPES),
  byteLength: z.number().int().nonnegative(),
  contentFingerprint: z.string().regex(/^[a-f0-9]{16}$/u),
  attachmentRetention: z.literal('request-only'),
  completionReason: z.string().min(1).max(120),
  stateWrite: z.literal('forbidden'),
});
export type VisionObservationTrace = z.infer<typeof VisionObservationTraceSchema>;

export const VisionObservationResultSchema = z.object({
  attemptId: z.string().min(1),
  status: z.enum(['mock-completed', 'rejected', 'cancelled', 'failed']),
  candidates: z.array(VisionObservationCandidateSchema).max(12),
  warnings: z.array(z.string().min(1).max(240)).max(8),
  trace: VisionObservationTraceSchema,
});
export type VisionObservationResult = z.infer<typeof VisionObservationResultSchema>;

type ParsedImage = {
  attemptId: string;
  attachmentId: string;
  mediaType: (typeof SUPPORTED_VISION_MEDIA_TYPES)[number];
  bytes: Buffer;
  traceBase: Omit<VisionObservationTrace, 'stage' | 'completionReason'>;
};

export type MockVisionExecutor = (image: { mediaType: ParsedImage['mediaType']; bytes: Buffer }, signal?: AbortSignal) => Promise<VisionObservationCandidate[]>;

export type MockVisionPort = {
  observe(input: z.input<typeof VisionObservationRequestSchema>, signal?: AbortSignal): Promise<VisionObservationResult>;
};

function matchesImageSignature(mediaType: ParsedImage['mediaType'], bytes: Buffer): boolean {
  if (mediaType === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mediaType === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12 && bytes.subarray(0, 4).equals(Buffer.from('RIFF')) && bytes.subarray(8, 12).equals(Buffer.from('WEBP'));
}

function makeTraceBase(image: Omit<ParsedImage, 'bytes'>): ParsedImage['traceBase'] {
  return {
    attemptId: image.attemptId,
    provider: 'mock',
    attachmentId: image.attachmentId,
    mediaType: image.mediaType,
    byteLength: image.traceBase.byteLength,
    contentFingerprint: image.traceBase.contentFingerprint,
    attachmentRetention: 'request-only',
    stateWrite: 'forbidden',
  };
}

function result(input: ParsedImage, status: VisionObservationResult['status'], completionReason: string, candidates: VisionObservationCandidate[] = [], warnings: string[] = []): VisionObservationResult {
  return VisionObservationResultSchema.parse({
    attemptId: input.attemptId,
    status,
    candidates,
    warnings,
    trace: { ...makeTraceBase(input), stage: status, completionReason },
  });
}

function parseImage(input: z.input<typeof VisionObservationRequestSchema>): ParsedImage | undefined {
  const request = VisionObservationRequestSchema.safeParse(input);
  if (!request.success) return undefined;
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/u.exec(request.data.dataUrl);
  if (!match || match[2].length % 4 !== 0) return undefined;
  const mediaType = match[1] as ParsedImage['mediaType'];
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_VISION_IMAGE_BYTES || !matchesImageSignature(mediaType, bytes)) return undefined;
  const fingerprint = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
  const traceBase: ParsedImage['traceBase'] = {
    attemptId: request.data.attemptId,
    provider: 'mock',
    attachmentId: request.data.attachmentId,
    mediaType,
    byteLength: bytes.length,
    contentFingerprint: fingerprint,
    attachmentRetention: 'request-only',
    stateWrite: 'forbidden',
  };
  return { attemptId: request.data.attemptId, attachmentId: request.data.attachmentId, mediaType, bytes, traceBase };
}

function rejected(input: z.input<typeof VisionObservationRequestSchema>): VisionObservationResult {
  const parsed = VisionObservationRequestSchema.safeParse(input);
  const attemptId = parsed.success ? parsed.data.attemptId : 'invalid-vision-request';
  const attachmentId = parsed.success ? parsed.data.attachmentId : 'invalid-attachment';
  const fallback: ParsedImage = {
    attemptId,
    attachmentId,
    mediaType: 'image/png',
    bytes: Buffer.alloc(0),
    traceBase: { attemptId, provider: 'mock', attachmentId, mediaType: 'image/png', byteLength: 0, contentFingerprint: '0000000000000000', attachmentRetention: 'request-only', stateWrite: 'forbidden' },
  };
  return result(fallback, 'rejected', 'invalid-image-input', [], ['图片格式、内容签名或大小不符合视觉观察契约。']);
}

const defaultMockExecutor: MockVisionExecutor = async () => [{
  kind: 'unknown',
  label: 'Mock 图片观察候选',
  confidence: 0,
  evidence: '这是可控 Mock 返回，用于验证请求生命周期，不代表真实识图结果。',
  uncertainties: ['未调用真实视觉模型'],
}];

/**
 * A deliberately isolated test double. It validates raw image input within a
 * request, but never stores it, never calls a provider, and never writes facts.
 */
export function createMockVisionPort(executor: MockVisionExecutor = defaultMockExecutor): MockVisionPort {
  return {
    async observe(input, signal) {
      const image = parseImage(input);
      if (!image) return rejected(input);
      if (signal?.aborted) return result(image, 'cancelled', 'request-cancelled', [], ['观察请求已取消，未产生候选。']);
      try {
        const candidates = await executor({ mediaType: image.mediaType, bytes: image.bytes }, signal);
        if (signal?.aborted) return result(image, 'cancelled', 'request-cancelled', [], ['观察请求已取消，已忽略迟到结果。']);
        return result(image, 'mock-completed', 'mock-result', candidates, ['Mock 仅验证视觉请求契约，不是模型识图结果。']);
      } catch {
        return result(image, 'failed', 'mock-upstream-failed', [], ['Mock 观察器发生可控失败，未产生候选。']);
      }
    },
  };
}
