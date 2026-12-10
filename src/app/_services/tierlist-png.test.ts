// @vitest-environment node

import sharp from 'sharp';
import { expect, it, vi } from 'vitest';
import type { PreviewPngGenerationProgress } from '@/app/_lib/preview-png-stream';
import { previewWatermark as mark } from '@/app/_lib/preview-watermark';
import type { TierlistDocument } from '@/app/_lib/tierlist-sync';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

import { renderExportTextPaths } from './export-text-paths';
import { renderTierlistPng } from './tierlist-png';

it('bakes watermark lettering into the bottom row of the PNG', async () => {
  const png = await renderTierlistPng({
    version: 1,
    imageMode: 'natural',
    ranks: ['S'],
    rankDetails: { S: { label: 'S', color: '#ffffff' } },
    items: [],
  });
  const { data, info } = await sharp(png)
    .extract({
      left: mark.x * 2,
      top: (160 - mark.bottom - mark.height) * 2,
      width: 280,
      height: mark.height * 2,
    })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const brightness = Array.from(
    { length: info.width * info.height },
    (_, pixel) => data[pixel * info.channels],
  );
  expect(Math.min(...brightness)).toBeGreaterThan(180);
  expect(Math.max(...brightness) - Math.min(...brightness)).toBeGreaterThan(10);
});

it('renders the exported board layout as a bounded PNG with local posters and edited titles', async () => {
  const png = await renderTierlistPng({
    version: 1,
    imageMode: 'natural',
    ranks: ['S', 'Watching'],
    items: [
      {
        id: 'sample',
        rank: 'S',
        label: 'TEST',
        image: {
          src: '/tier-samples/square.svg',
          width: 400,
          height: 400,
          alt: 'TEST',
        },
        trim: { left: 0.25, top: 0, right: 1, bottom: 1 },
        title: {
          text: 'English title',
          color: '#ffffff',
          position: 'bottom',
          wrap: true,
        },
      },
    ],
  });
  const image = await sharp(png).metadata();
  expect(image.format).toBe('png');
  expect(image.height).toBe(640);
  expect(image.isPalette).toBe(false);
  expect(image.width).toBeGreaterThan(600);
});

it('outlines rank and poster text without relying on SVG text or installed fonts', async () => {
  const paths = await renderExportTextPaths({
    version: 1,
    imageMode: 'natural',
    ranks: ['S'],
    rankDetails: { S: { label: 'S+ 日本語 Чудово', color: '#ffffff' } },
    items: [
      {
        id: 'text',
        rank: 'S',
        label: 'Unknown',
        title: {
          text: 'Oshi no Ko',
          position: 'bottom',
          color: '#ffffff',
          wrap: false,
        },
      },
    ],
  });
  expect(paths).toContain('<path d="');
  expect(paths).not.toContain('<text');
  expect(paths).toContain('non-scaling-stroke');
});

it('exports 1,200 posters at higher resolution and full color', async () => {
  const ranks = ['S', 'A', 'B', 'C', 'D', 'F', 'Watching', 'Dropped'] as const;
  const document: TierlistDocument = {
    version: 1,
    imageMode: 'natural',
    ranks: [...ranks],
    items: Array.from({ length: 1200 }, (_, index) => ({
      id: `anime-${index}`,
      rank: ranks[index % ranks.length],
      label: `Anime ${index}`,
      image: {
        src: index % 2 ? '/tier-samples/portrait.svg' : '/curated/steins-gate.png',
        width: 200,
        height: 300,
        alt: 'Poster',
      },
    })),
  };
  const stages: PreviewPngGenerationProgress[] = [];
  const png = await renderTierlistPng(document, 'export', {
    onProgress: (progress) => stages.push(progress),
  });
  const compact = await sharp(await renderTierlistPng(document, 'inline')).metadata();
  const exportImage = await sharp(png).metadata();
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });

  expect(data.byteLength).toBe(info.width * info.height * info.channels);
  expect(info.width * info.height).toBeGreaterThan(2 * compact.width * compact.height);
  expect(png.byteLength).toBeGreaterThan(2_500_000);
  expect(exportImage.isPalette).toBe(false);
  expect(stages[0]).toEqual({ stage: 'posters', completed: 0, total: 2 });
  expect(stages.at(-2)).toEqual({ stage: 'posters', completed: 2, total: 2 });
  expect(stages.at(-1)).toEqual({ stage: 'encoding' });
}, 30_000);
