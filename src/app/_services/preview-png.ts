import {
  type PreviewPngProgress,
  previewPngEventSchema,
  previewPngStreamType,
} from '@/app/_lib/preview-png-stream';

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const pngEnd = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

const readProgress = async (
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onProgress?: (progress: PreviewPngProgress) => void,
) => {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let pending = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      throw new Error('The PNG download ended early.');
    }

    let start = 0;
    let newline = value.indexOf(10);
    while (newline !== -1) {
      const event = previewPngEventSchema.parse(
        JSON.parse(pending + decoder.decode(value.subarray(start, newline))),
      );
      start = newline + 1;
      if (event.stage === 'error') {
        throw new Error('PNG export is unavailable.');
      }
      if (event.stage === 'download') {
        return { total: event.total, firstBytes: value.subarray(start) };
      }
      onProgress?.(event);
      pending = '';
      newline = value.indexOf(10, start);
    }
    if (pending.length + value.length - start > 1024) {
      throw new Error('The PNG download is invalid.');
    }
    pending += decoder.decode(value.subarray(start), { stream: true });
  }
};

export const fetchPreviewPng = async (
  id: string,
  {
    signal,
    onProgress,
  }: { signal: AbortSignal; onProgress?: (progress: PreviewPngProgress) => void },
) => {
  const response = await fetch(`/api/tierlist-preview/${encodeURIComponent(id)}/image?progress=2`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(310_000)]),
  });
  if (
    !response.ok ||
    response.headers.get('Content-Type')?.split(';')[0] !== previewPngStreamType ||
    !response.body
  ) {
    await response.body?.cancel();
    throw new Error('PNG export is unavailable.');
  }

  const reader = response.body.getReader();
  try {
    const { total, firstBytes } = await readProgress(reader, onProgress);
    let received = 0;
    let lastReported = 0;
    onProgress?.({ stage: 'download', completed: 0, total });

    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        received = firstBytes.byteLength;
        if (received > total) {
          throw new Error('The PNG download is invalid.');
        }
        if (received) {
          controller.enqueue(firstBytes);
          onProgress?.({ stage: 'download', completed: received, total });
        }
      },
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) {
          if (received !== total) {
            throw new Error('The PNG download ended early.');
          }
          controller.close();
          return;
        }
        received += value.byteLength;
        if (received > total) {
          throw new Error('The PNG download is invalid.');
        }
        controller.enqueue(value);
        const now = performance.now();
        if (received === total || now - lastReported >= 100) {
          onProgress?.({ stage: 'download', completed: received, total });
          lastReported = now;
        }
      },
    });

    const png = await new Response(body, { headers: { 'Content-Type': 'image/png' } }).blob();
    const [start, end] = await Promise.all([
      png.slice(0, pngSignature.length).arrayBuffer(),
      png.slice(-pngEnd.length).arrayBuffer(),
    ]);
    const first = new Uint8Array(start);
    const last = new Uint8Array(end);
    if (
      !pngSignature.every((byte, index) => byte === first[index]) ||
      !pngEnd.every((byte, index) => byte === last[index])
    ) {
      throw new Error('The server did not return a complete PNG.');
    }
    return png;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
};
