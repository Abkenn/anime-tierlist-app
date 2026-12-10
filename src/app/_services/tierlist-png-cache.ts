import { setTimeout } from 'node:timers/promises';
import { tierlistShareIdPattern } from '@/app/_lib/tierlist-share-id';
import 'server-only';
import { randomUUID } from 'node:crypto';
import { cacheLife, cacheTag } from 'next/cache';
import { consumeTierlistRateLimit } from '@/app/_data/mutations/tierlist';
import {
  claimTierlistPng,
  releaseTierlistPng,
  renewTierlistPng,
} from '@/app/_data/mutations/tierlist-png';
import { findTierlistShare } from '@/app/_data/queries/tierlist-share';
import type { PreviewPngGenerationProgress } from '@/app/_lib/preview-png-stream';
import { tierlistDocumentSchema } from '@/app/_lib/tierlist-sync';
import { renderTierlistPng } from './tierlist-png';

const renderCachedThumbnail = async (id: string, fingerprint: string, document: unknown) => {
  'use cache';
  cacheLife('weeks');
  cacheTag(`tierlist-thumbnail:${id}:${fingerprint}`);

  const allowed = await consumeTierlistRateLimit({
    id: `tierlist-thumbnail:${id}`,
    limit: 12,
    windowMs: 3_600_000,
  });
  if (!allowed) {
    throw new Error('Image generation is temporarily limited.');
  }

  return new Uint8Array(
    await renderTierlistPng(tierlistDocumentSchema.parse(document), 'thumbnail'),
  );
};

export const getTierlistPng = async (
  slug: string,
  variant: 'export' | 'inline' | 'thumbnail',
  options?: { onProgress?: (progress: PreviewPngGenerationProgress) => void; signal: AbortSignal },
) => {
  if (!tierlistShareIdPattern.test(slug)) {
    return null;
  }
  const id = slug.split('.')[0];
  if (!/^[A-Za-z0-9_-]{16}$/u.test(id)) {
    return null;
  }
  const share = await findTierlistShare(id);
  if (!share) {
    return null;
  }
  if (variant === 'thumbnail') {
    return {
      status: 'generated' as const,
      png: await renderCachedThumbnail(id, share.fingerprint, share.document),
      fingerprint: share.fingerprint,
    };
  }
  const generate = async () => {
    options?.signal.throwIfAborted();
    const allowed = await consumeTierlistRateLimit({
      id: `tierlist-${variant === 'export' ? 'png' : 'inline-png'}:${id}`,
      limit: 12,
      windowMs: 3_600_000,
    });
    if (!allowed) {
      throw new Error('Image generation is temporarily limited.');
    }

    const document = tierlistDocumentSchema.parse(share.document);
    return renderTierlistPng(document, variant, options);
  };
  if (variant === 'inline') {
    return { status: 'generated' as const, png: await generate() };
  }
  const identity = {
    shareId: id,
    token: randomUUID(),
  };
  let claim = await claimTierlistPng(identity);
  const deadline = Date.now() + 120_000;
  if (!claim) {
    options?.onProgress?.({ stage: 'waiting' });
  }
  while (!claim && Date.now() < deadline) {
    await setTimeout(2000, undefined, { signal: options?.signal });
    claim = await claimTierlistPng(identity);
  }
  if (!claim) {
    return { status: 'pending' as const };
  }

  try {
    let renewal: Promise<unknown> | undefined;
    const heartbeat = setInterval(() => {
      renewal ??= renewTierlistPng(identity)
        .catch((error: unknown) => console.error('Unable to renew tierlist PNG lease.', error))
        .finally(() => {
          renewal = undefined;
        });
    }, 20_000);
    const png = await generate().finally(async () => {
      clearInterval(heartbeat);
      await renewal;
    });
    options?.signal.throwIfAborted();
    return { status: 'generated' as const, png };
  } finally {
    await releaseTierlistPng(identity).catch((error: unknown) => {
      console.error('Unable to release tierlist PNG lease.', error);
    });
  }
};
