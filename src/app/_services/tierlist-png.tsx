import 'server-only';
import { prerender } from 'react-dom/static';
import sharp from 'sharp';
import { PreviewBoardSurface } from '@/app/_components/sharing/preview-board-surface';
import type { PreviewPngGenerationProgress } from '@/app/_lib/preview-png-stream';
import { usesAutomaticTitleColor } from '@/app/_lib/tier-item-title';
import { exportCanvasSize, layoutExportBoard } from '@/app/_lib/tierlist-export-layout';
import type { TierlistDocument } from '@/app/_lib/tierlist-sync';
import { contrastingTitleColor, titleSampleSize } from '@/app/_lib/title-contrast';
import { boardWatermarkColor, watermarkPosters } from '@/app/_lib/watermark-contrast';
import { embedExportPoster } from './export-poster';
import { renderExportTextPaths } from './export-text-paths';

export const renderTierlistPng = async (
  sourceDocument: TierlistDocument,
  variant: 'export' | 'inline' | 'thumbnail' = 'export',
  options?: { onProgress?: (progress: PreviewPngGenerationProgress) => void; signal?: AbortSignal },
) => {
  const document =
    variant === 'thumbnail' && sourceDocument.items.length > 300
      ? {
          ...sourceDocument,
          items: sourceDocument.ranks
            .flatMap((rank) =>
              sourceDocument.items.filter((item) => item.rank === rank).slice(0, 12),
            )
            .slice(0, 150),
        }
      : sourceDocument;
  const board = layoutExportBoard(document);
  const dense = document.items.length > 300;
  const { onProgress, signal } = options ?? {};
  const sources = [
    ...new Set(document.items.flatMap((item) => (item.image ? [item.image.src] : []))),
  ];
  const embedded = new Map<string, string>();
  const samples = new Map<string, Buffer>();
  const automaticSources = new Set(
    document.items.flatMap((item) =>
      item.title && usesAutomaticTitleColor(item.title) && item.image ? [item.image.src] : [],
    ),
  );
  if (variant !== 'thumbnail') {
    watermarkPosters({ ...board, mode: document.imageMode }).forEach(({ item }) => {
      if (item.image) {
        automaticSources.add(item.image.src);
      }
    });
  }
  let next = 0;
  let completed = 0;
  let lastReported = 0;
  if (sources.length) {
    onProgress?.({ stage: 'posters', completed, total: sources.length });
  }
  const worker = async () => {
    while (next < sources.length) {
      signal?.throwIfAborted();
      const source = sources[next++];
      try {
        const poster = await embedExportPoster(source, { dense, signal });
        embedded.set(source, poster.source);
        if (automaticSources.has(source)) {
          samples.set(
            source,
            await sharp(poster.bytes)
              .resize(titleSampleSize, titleSampleSize, { fit: 'fill' })
              .ensureAlpha()
              .raw()
              .toBuffer(),
          );
        }
      } catch {
        // Unavailable posters retain their labels, matching the client export fallback.
        embedded.set(source, '');
      }
      completed += 1;
      if (completed === sources.length || Date.now() - lastReported >= 400) {
        lastReported = Date.now();
        onProgress?.({ stage: 'posters', completed, total: sources.length });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(dense ? 16 : 8, sources.length) }, worker));
  signal?.throwIfAborted();
  onProgress?.({ stage: 'encoding' });
  const printable: TierlistDocument = {
    ...document,
    items: document.items.map((item) => {
      const source = item.image ? (embedded.get(item.image.src) ?? '') : '';
      let title = item.title;
      const pixels = item.image && samples.get(item.image.src);
      if (title && usesAutomaticTitleColor(title) && pixels) {
        title = {
          ...title,
          color: contrastingTitleColor(pixels, item, document.imageMode),
        };
      }
      return {
        ...item,
        title,
        image: item.image ? { ...item.image, src: source } : undefined,
      };
    }),
  };
  const { prelude } = await prerender(
    <PreviewBoardSurface {...layoutExportBoard(printable)} mode={printable.imageMode} />,
  );
  const markup = await new Response(prelude).text();
  const outlines = await renderExportTextPaths(
    printable,
    variant !== 'thumbnail' && boardWatermarkColor({ ...board, mode: document.imageMode }, samples),
  );
  const withoutText = markup.replace(/<text\b[^>]*>[\s\S]*?<\/text>/gu, '');
  const end = withoutText.lastIndexOf('</svg>');
  const svg = `${withoutText.slice(0, end)}${outlines}</svg>`;
  const output =
    variant === 'export'
      ? exportCanvasSize(board.width, board.height, { maxSide: 32_760, maxPixels: 36_000_000 })
      : exportCanvasSize(board.width, board.height);

  const input = Buffer.from(
    svg
      .replace(/(<svg[^>]*?)width="[^"]*"/u, `$1width="${output.width}"`)
      .replace(/(<svg[^>]*?)height="[^"]*"/u, `$1height="${output.height}"`),
  );
  signal?.throwIfAborted();
  if (variant === 'export') {
    return sharp(input).flatten({ background: '#1c1c1c' }).png({ compressionLevel: 4 }).toBuffer();
  }
  const scale = variant === 'thumbnail' ? Math.min(1, 640 / output.width, 400 / output.height) : 1;
  let width = Math.max(1, Math.round(output.width * scale));
  let height = Math.max(1, Math.round(output.height * scale));
  const raster = await sharp(input)
    .resize(width, height)
    .raw()
    .toBuffer({ resolveWithObject: true });
  let png: Buffer;
  do {
    signal?.throwIfAborted();
    png = await sharp(raster.data, { raw: raster.info })
      .resize(width, height)
      .png({ palette: true, quality: 90, effort: dense ? 3 : 7 })
      .toBuffer();
    width = Math.max(1, Math.floor(width * 0.8));
    height = Math.max(1, Math.floor(height * 0.8));
  } while (png.length > 2_500_000);

  return png;
};
