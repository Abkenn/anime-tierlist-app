import {
  maxPreviewPngBytes,
  type PreviewPngProgress,
  previewPngEventSchema,
  previewPngStreamType,
} from '@/app/_lib/preview-png-stream';

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
const pngEnd = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

export const fetchPreviewPng = async (
  id: string,
  {
    signal,
    onProgress,
  }: { signal: AbortSignal; onProgress?: (progress: PreviewPngProgress) => void },
) => {
  const response = await fetch(`/api/tierlist-preview/${encodeURIComponent(id)}/image?progress=1`, {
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

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let pending = '';
  let transferring = false;
  let received = 0;
  let total: number | undefined;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        throw new Error('The PNG download ended early.');
      }

      pending += value;
      let newline = pending.indexOf('\n');
      while (newline !== -1) {
        const event = previewPngEventSchema.parse(JSON.parse(pending.slice(0, newline)));
        pending = pending.slice(newline + 1);
        newline = pending.indexOf('\n');

        switch (event.stage) {
          case 'error':
            throw new Error('PNG export is unavailable.');
          case 'download':
            transferring = true;
            total = event.total;
            onProgress?.({ stage: 'download', completed: 0, total });
            break;
          case 'chunk': {
            const chunk = Uint8Array.from(atob(event.data), (character) => character.charCodeAt(0));
            received += chunk.byteLength;
            if (!transferring || received > (total ?? maxPreviewPngBytes)) {
              throw new Error('The PNG download is invalid.');
            }
            chunks.push(chunk);
            onProgress?.({ stage: 'download', completed: received, total });
            break;
          }
          case 'done': {
            if (!transferring || (total && received !== total)) {
              throw new Error('The PNG download ended early.');
            }
            const png = new Blob(chunks, { type: 'image/png' });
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
          }
          default:
            onProgress?.(event);
        }
      }
      if (pending.length > 90_000) {
        throw new Error('The PNG download is invalid.');
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
};
