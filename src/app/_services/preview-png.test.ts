// @vitest-environment node

import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { afterEach, expect, it, vi } from 'vitest';
import { previewPngStreamType } from '@/app/_lib/preview-png-stream';
import { fetchPreviewPng } from './preview-png';
import { streamTierlistPng } from './stream-tierlist-png';
import { getTierlistPng } from './tierlist-png-cache';

vi.mock('server-only', () => ({}));
vi.mock('@/app/_data/mutations/tierlist-png', () => ({ clearMissingTierlistPng: vi.fn() }));
vi.mock('./tierlist-png-cache', () => ({ getTierlistPng: vi.fn() }));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('streams progress and hands off the original PNG bytes across chunk boundaries', async () => {
  const png = await sharp(randomBytes(256 * 256 * 3), {
    raw: { width: 256, height: 256, channels: 3 },
  })
    .png()
    .toBuffer();
  vi.mocked(getTierlistPng).mockImplementation(async (_id, _variant, options) => {
    options?.onProgress({ stage: 'posters', completed: 900, total: 1100 });
    options?.onProgress({ stage: 'encoding' });
    return { status: 'generated', png };
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((_url, { signal }: RequestInit) => {
      const response = streamTierlistPng('share-id', signal ?? new AbortController().signal);
      const body = response.body?.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            const middle = Math.floor(chunk.length / 2);
            controller.enqueue(chunk.subarray(0, middle));
            controller.enqueue(chunk.subarray(middle));
          },
        }),
      );
      return Promise.resolve(new Response(body, { headers: response.headers }));
    }),
  );
  const onProgress = vi.fn();
  const result = await fetchPreviewPng('share-id', {
    signal: new AbortController().signal,
    onProgress,
  });

  expect(result.type).toBe('image/png');
  expect(Buffer.from(await result.arrayBuffer())).toEqual(png);
  expect(onProgress).toHaveBeenCalledWith({ stage: 'posters', completed: 900, total: 1100 });
  expect(onProgress).toHaveBeenCalledWith({
    stage: 'download',
    completed: 64 * 1024,
    total: png.length,
  });
});

it.each([
  ['a Vercel HTML 500 page', () => new Response('<html>Error</html>', { status: 500 })],
  [
    'an interrupted stream',
    () =>
      new Response('{"stage":"download","total":10}\n{"stage":"chunk","data":"AAAA"}\n', {
        headers: { 'Content-Type': previewPngStreamType },
      }),
  ],
  [
    'a completed stream with invalid PNG bytes',
    () =>
      new Response(
        '{"stage":"download","total":3}\n{"stage":"chunk","data":"AAAA"}\n{"stage":"done"}\n',
        {
          headers: { 'Content-Type': previewPngStreamType },
        },
      ),
  ],
])('rejects %s before it reaches the download control', async (_label, response) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response()),
  );
  await expect(
    fetchPreviewPng('share-id', { signal: new AbortController().signal }),
  ).rejects.toThrow();
});
