import 'server-only';
import { clearMissingTierlistPng } from '@/app/_data/mutations/tierlist-png';
import {
  maxPreviewPngBytes,
  type PreviewPngGenerationProgress,
  previewPngStreamType,
} from '@/app/_lib/preview-png-stream';
import { getTierlistPng } from './tierlist-png-cache';

export const streamTierlistPng = (shareId: string, requestSignal: AbortSignal) => {
  const { readable, writable } = new TransformStream<Uint8Array>();
  const writer = writable.getWriter();
  const abort = new AbortController();
  const signal = AbortSignal.any([requestSignal, abort.signal]);
  void writer.closed.catch(() => abort.abort());
  const encoder = new TextEncoder();
  const send = (event: object) => writer.write(encoder.encode(`${JSON.stringify(event)}\n`));
  const onProgress = (progress: PreviewPngGenerationProgress) => {
    void send(progress).catch(() => abort.abort());
  };
  const sendBytes = async (data: Uint8Array) => {
    for (let offset = 0; offset < data.byteLength; offset += 64 * 1024) {
      const chunk = data.subarray(offset, offset + 64 * 1024);
      await send({ stage: 'chunk', data: Buffer.from(chunk).toString('base64') });
    }
  };
  const openCachedPng = (url: string) => fetch(url, { signal, cache: 'no-store' });

  const run = async () => {
    try {
      await send({ stage: 'starting' });
      let image = await getTierlistPng(shareId, 'export', { signal, onProgress });
      let cached = image?.status === 'ready' ? await openCachedPng(image.url) : undefined;
      if (image?.status === 'ready' && (cached?.status === 404 || cached?.status === 410)) {
        await cached.body?.cancel();
        await clearMissingTierlistPng(shareId.split('.')[0], image.url);
        image = await getTierlistPng(shareId, 'export', { signal, onProgress });
        cached = image?.status === 'ready' ? await openCachedPng(image.url) : undefined;
      }

      if (image?.status === 'generated') {
        await send({ stage: 'download', total: image.png.byteLength });
        await sendBytes(image.png);
      } else if (
        cached?.ok &&
        cached.body &&
        cached.headers.get('Content-Type')?.split(';')[0] === 'image/png'
      ) {
        const total = Number(cached.headers.get('Content-Length')) || undefined;
        if (total && total > maxPreviewPngBytes) {
          await cached.body.cancel();
          throw new Error('Cached PNG exceeds the export size limit.');
        }
        await send({ stage: 'download', total });
        let received = 0;
        for await (const chunk of cached.body) {
          received += chunk.byteLength;
          if (received > maxPreviewPngBytes) {
            throw new Error('Cached PNG exceeds the export size limit.');
          }
          await sendBytes(chunk);
        }
        if (total && received !== total) {
          throw new Error('Cached PNG is incomplete.');
        }
      } else {
        await cached?.body?.cancel();
        await send({ stage: 'error' });
        return;
      }
      await send({ stage: 'done' });
    } catch (error) {
      if (!signal.aborted) {
        console.error('Unable to stream tierlist PNG.', error);
        await send({ stage: 'error' }).catch(() => abort.abort());
      }
    } finally {
      await writer.close().catch(() => abort.abort());
    }
  };
  void run();

  return new Response(readable, {
    headers: {
      'Content-Type': `${previewPngStreamType}; charset=utf-8`,
      'Cache-Control': 'no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
