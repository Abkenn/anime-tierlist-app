import { z } from 'zod';

export const previewPngStreamType = 'application/x-ndjson';
export const maxPreviewPngBytes = 2_500_000;

export type PreviewPngGenerationProgress =
  | { stage: 'waiting' | 'encoding' | 'storing' }
  | { stage: 'posters'; completed: number; total: number };

export type PreviewPngProgress =
  | PreviewPngGenerationProgress
  | { stage: 'starting' }
  | { stage: 'download'; completed: number; total?: number };

export const previewPngEventSchema = z.discriminatedUnion('stage', [
  z.object({ stage: z.literal('starting') }),
  z.object({ stage: z.enum(['waiting', 'encoding', 'storing']) }),
  z.object({ stage: z.literal('done') }),
  z.object({ stage: z.literal('error') }),
  z.object({
    stage: z.literal('posters'),
    completed: z.int().nonnegative(),
    total: z.int().positive(),
  }),
  z.object({
    stage: z.literal('download'),
    total: z.int().positive().max(maxPreviewPngBytes).optional(),
  }),
  z.object({ stage: z.literal('chunk'), data: z.string().max(87_384) }),
]);
