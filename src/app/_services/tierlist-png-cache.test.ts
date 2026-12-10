import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  release: vi.fn(),
  renew: vi.fn(),
  share: vi.fn(),
  render: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/app/_data/mutations/tierlist-png', () => ({
  claimTierlistPng: mocks.claim,
  releaseTierlistPng: mocks.release,
  renewTierlistPng: mocks.renew,
}));
vi.mock('@/app/_data/queries/tierlist-share', () => ({
  findTierlistShare: mocks.share,
}));
vi.mock('@/app/_data/mutations/tierlist', () => ({
  consumeTierlistRateLimit: vi.fn(async () => true),
}));
vi.mock('./tierlist-png', () => ({ renderTierlistPng: mocks.render }));

import { getTierlistPng } from './tierlist-png-cache';

const id = 'a'.repeat(16);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.claim.mockResolvedValue(true);
  mocks.release.mockResolvedValue(undefined);
  mocks.share.mockResolvedValue({
    id,
    fingerprint: 'version',
    document: { version: 1, imageMode: 'natural', ranks: ['S'], items: [] },
  });
});
it('generates the full PNG on demand and releases the lease', async () => {
  mocks.render.mockResolvedValue(Buffer.from('png'));
  await expect(getTierlistPng(id, 'export')).resolves.toEqual({
    status: 'generated',
    png: Buffer.from('png'),
  });
  expect(mocks.render).toHaveBeenCalledOnce();
  expect(mocks.release).toHaveBeenCalledOnce();
});

it('releases the lease after a failed render so the next request can retry', async () => {
  mocks.render.mockRejectedValue(new Error('Unable to render'));
  await expect(getTierlistPng(id, 'export')).rejects.toThrow('Unable to render');
  expect(mocks.release).toHaveBeenCalledOnce();
});
