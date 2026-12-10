import 'server-only';
import { db } from '@/prisma/db';

const leaseDurationMs = 60_000n;
type ExportLease = { shareId: string; token: string };

export const claimTierlistPng = async ({ shareId, token }: ExportLease) =>
  db.transaction(async (tx) => {
    await tx.query(
      db.raw.sql`SELECT id FROM "TierlistShare" WHERE id = ${shareId} FOR UPDATE`
        .returnsRow({ id: 'pg/text@1' })
        .build(),
    );
    const existing = await tx.orm.public.TierlistPng.where({ shareId }).first();
    const now = BigInt(Date.now());
    if (existing?.leaseUntil && existing.leaseUntil > now) {
      return false;
    }

    const lease = { leaseToken: token, leaseUntil: now + leaseDurationMs };
    await tx.orm.public.TierlistPng.upsert({
      create: { shareId, lastUsedAt: now, ...lease },
      update: lease,
      conflictOn: { shareId },
    });
    return true;
  });

export const releaseTierlistPng = ({ shareId, token }: ExportLease) =>
  db.orm.public.TierlistPng.where({ shareId, leaseToken: token }).update({
    leaseToken: null,
    leaseUntil: null,
  });

export const renewTierlistPng = ({ shareId, token }: ExportLease) =>
  db.orm.public.TierlistPng.where({ shareId, leaseToken: token }).update({
    leaseUntil: BigInt(Date.now()) + leaseDurationMs,
  });
