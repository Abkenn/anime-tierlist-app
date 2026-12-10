import { z } from 'zod';

export const previewPngStreamType = 'application/vnd.anime-tierlist.png-stream';
// The full export is RGB and bounded to 36 megapixels.
const maxPreviewPngBytes = 112_000_000;

export type PreviewPngGenerationProgress =
  | { stage: 'waiting' | 'encoding' }
  | { stage: 'posters'; completed: number; total: number };

export type PreviewPngProgress =
  | PreviewPngGenerationProgress
  | { stage: 'starting' }
  | { stage: 'download'; completed: number; total: number };

export const previewPngEventSchema = z.discriminatedUnion('stage', [
  z.object({ stage: z.literal('starting') }),
  z.object({ stage: z.enum(['waiting', 'encoding']) }),
  z.object({ stage: z.literal('error') }),
  z.object({
    stage: z.literal('posters'),
    completed: z.int().nonnegative(),
    total: z.int().positive(),
  }),
  z.object({
    stage: z.literal('download'),
    total: z.int().positive().max(maxPreviewPngBytes),
  }),
]);
