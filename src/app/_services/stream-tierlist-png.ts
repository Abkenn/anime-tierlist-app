import 'server-only';
import {
  type PreviewPngGenerationProgress,
  previewPngStreamType,
} from '@/app/_lib/preview-png-stream';
import { getTierlistPng } from './tierlist-png-cache';

export function* pngChunks(png: Uint8Array) {
  const chunkSize = 64 * 1024;
  for (let offset = 0; offset < png.byteLength; offset += chunkSize) {
    yield png.subarray(offset, offset + chunkSize);
  }
}

export const streamTierlistPng = (shareId: string, requestSignal: AbortSignal, legacy: boolean) => {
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

  const run = async () => {
    let sendingPng = false;
    try {
      await send({ stage: 'starting' });
      const image = await getTierlistPng(shareId, legacy ? 'inline' : 'export', {
        signal,
        onProgress,
      });
      if (image?.status !== 'generated') {
        await send({ stage: 'error' });
        return;
      }

      // The final progress record gives the exact length of the PNG bytes that follow it.
      await send({ stage: 'download', total: image.png.byteLength });
      sendingPng = true;
      for (const chunk of pngChunks(image.png)) {
        signal.throwIfAborted();
        await (legacy
          ? send({ stage: 'chunk', data: Buffer.from(chunk).toString('base64') })
          : writer.write(chunk));
      }
      if (legacy) {
        await send({ stage: 'done' });
      }
    } catch (error) {
      if (!signal.aborted) {
        console.error('Unable to stream tierlist PNG.', error);
        if (!sendingPng || legacy) {
          await send({ stage: 'error' }).catch(() => abort.abort());
        }
      }
    } finally {
      await writer.close().catch(() => abort.abort());
    }
  };
  void run();

  return new Response(readable, {
    headers: {
      'Content-Type': legacy ? 'application/x-ndjson; charset=utf-8' : previewPngStreamType,
      'Cache-Control': 'no-store, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
};
