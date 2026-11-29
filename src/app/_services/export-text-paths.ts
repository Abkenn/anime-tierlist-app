import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { create, type Font } from 'fontkit';
import { previewWatermark as mark } from '@/app/_lib/preview-watermark';
import { contrastingTextColor } from '@/app/_lib/text-contrast';
import {
  exportPosterSize,
  exportTextLines,
  exportTitle,
  layoutExportBoard,
} from '@/app/_lib/tierlist-export-layout';
import type { TierlistDocument } from '@/app/_lib/tierlist-sync';
import type { HexColor } from '@/app/_types/tierlist.types';

let loadedFont: Promise<Font> | undefined;
const readExportFont = async (filename: 'NotoSansCJKjp-Regular.otf' | 'Geist-Medium.ttf') => {
  const data = await readFile(join(process.cwd(), 'src/app/_assets/fonts', filename));
  const font = create(data);
  if (!('layout' in font)) {
    throw new Error('The export font must be a single font.');
  }

  return font;
};
let watermarkFont: Promise<Font> | undefined;

const loadWatermarkFont = () => {
  watermarkFont ??= readExportFont('Geist-Medium.ttf');

  return watermarkFont;
};

const loadFont = () => {
  loadedFont ??= readExportFont('NotoSansCJKjp-Regular.otf');

  return loadedFont;
};

type TextLine = {
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
};
const linePaths = (font: Font, line: TextLine) => {
  const run = font.layout(line.text);
  const scale = line.size / font.unitsPerEm;
  const width = run.positions.reduce((sum, position) => sum + position.xAdvance, 0);
  const scaleX = scale * Math.min(1, line.width / Math.max(1, width * scale));
  let x = line.x - (width * scaleX) / 2;

  return run.glyphs
    .map((glyph, index) => {
      const position = run.positions[index];
      const path = `<path d="${glyph.path.toSVG()}" vector-effect="non-scaling-stroke" transform="translate(${x + position.xOffset * scaleX} ${line.y - position.yOffset * scale}) scale(${scaleX} ${-scale})"/>`;
      x += position.xAdvance * scaleX;
      return path;
    })
    .join('');
};

export const renderExportTextPaths = async (
  document: TierlistDocument,
  watermarkColor: HexColor | false = mark.color,
) => {
  const font = await loadFont();
  const board = layoutExportBoard(document);

  const content = board.rows
    .map((row, rowIndex) => {
      const { lines, fontSize } = row.labelLayout;
      const rank = lines
        .map((text, index) =>
          linePaths(font, {
            text,
            x: exportPosterSize / 2,
            y:
              row.y +
              exportPosterSize / 2 +
              (index - (lines.length - 1) / 2) * fontSize * 1.25 +
              fontSize * 0.35,
            size: fontSize,
            width: exportPosterSize - 12,
          }),
        )
        .join('');
      const posters = row.posters
        .map((box, index) => {
          const title = exportTitle(box, document.imageMode);
          const fallback = box.item.image?.src
            ? ''
            : exportTextLines(box.item.label || 'Unavailable', box.width - 8, 14)
                .map((text, line) =>
                  linePaths(font, {
                    text,
                    x: box.x + box.width / 2,
                    y: box.y + 20 + line * 18,
                    size: 14,
                    width: box.width - 8,
                  }),
                )
                .join('');
          const titlePaths =
            title?.lines
              .map((text, line) =>
                linePaths(font, {
                  text,
                  x: title.x,
                  y: title.y + title.fontSize + line * title.fontSize * 1.25,
                  size: title.fontSize,
                  width: box.width - 8,
                }),
              )
              .join('') ?? '';

          return `<g clip-path="url(#poster-${rowIndex}-${index})"><g fill="#ededeb">${fallback}</g>${title ? `<g fill="${title.color}" stroke="${contrastingTextColor(title.color)}" stroke-width="1.5" paint-order="stroke" stroke-linejoin="round">${titlePaths}</g>` : ''}</g>`;
        })
        .join('');

      return `<g fill="${row.textColor}">${rank}</g>${posters}`;
    })
    .join('');
  if (watermarkColor === false) {
    return content;
  }

  const watermark = linePaths(await loadWatermarkFont(), {
    text: mark.text,
    x: mark.x + mark.width / 2,
    y: board.height - mark.bottom - 8,
    size: mark.fontSize,
    width: mark.width - 16,
  });

  return `${content}<g><rect x="${mark.x}" y="${board.height - mark.bottom - mark.height}" width="${mark.width}" height="${mark.height}" rx="2" fill="${mark.background}" opacity="${mark.backgroundOpacity}"/><g fill="${watermarkColor}" opacity="${mark.opacity}">${watermark}</g></g>`;
};
