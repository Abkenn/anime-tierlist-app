// @vitest-environment node

import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { afterEach, expect, it, vi } from 'vitest';
import { previewPngStreamType } from '@/app/_lib/preview-png-stream';
import { fetchPreviewPng } from './preview-png';
import { streamTierlistPng } from './stream-tierlist-png';
import { getTierlistPng } from './tierlist-png-cache';

vi.mock('server-only', () => ({}));
vi.mock('./tierlist-png-cache', () => ({ getTierlistPng: vi.fn() }));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('streams progress and hands off the original PNG bytes across chunk boundaries', async () => {
  const png = await sharp(randomBytes(1600 * 1200 * 3), {
    raw: { width: 1600, height: 1200, channels: 3 },
  })
    .png()
    .toBuffer();
  vi.mocked(getTierlistPng).mockImplementation(async (_id, _variant, options) => {
    options?.onProgress?.({ stage: 'posters', completed: 900, total: 1200 });
    options?.onProgress?.({ stage: 'encoding' });
    return { status: 'generated', png };
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((_url, { signal }: RequestInit) => {
      const response = streamTierlistPng('share-id', signal ?? new AbortController().signal, false);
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
  expect(result.size).toBeGreaterThan(5_000_000);
  expect(Buffer.from(await result.arrayBuffer()).equals(png)).toBe(true);
  expect(onProgress).toHaveBeenCalledWith({ stage: 'posters', completed: 900, total: 1200 });
  expect(onProgress).toHaveBeenLastCalledWith({
    stage: 'download',
    completed: png.length,
    total: png.length,
  });
});

it.each([
  ['a Vercel HTML 500 page', () => new Response('<html>Error</html>', { status: 500 })],
  [
    'an interrupted stream',
    () =>
      new Response('{"stage":"download","total":10}\nabc', {
        headers: { 'Content-Type': previewPngStreamType },
      }),
  ],
  [
    'a completed stream with invalid PNG bytes',
    () =>
      new Response('{"stage":"download","total":3}\nabc', {
        headers: { 'Content-Type': previewPngStreamType },
      }),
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
