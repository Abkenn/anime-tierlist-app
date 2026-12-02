import 'server-only';
import { db } from '@/prisma/db';
import {
  adminGalleryAliases,
  adminGalleryOwner,
  galleryOwnerAliases,
  reportedFixtureOwners,
} from './community-owners';

export const communityPageSize = 9;

// Historical test owners. Exclude these from discovery while preserving their saved boards.
const fixtureOwnerIds = [
  '0714fe00-49c1-4550-a9d5-d362de39e5ac',
  'c7644821-fa21-451b-8862-395a7decd102',
  '57cde346-9477-4e36-b29b-7736290c5c1f',
  '6c32faec-c20c-47fc-a294-5df4fe526515',
  'f44caef3-3368-46ba-a1ab-4a5272fd16de',
  'fc0348bd-3fe0-4487-b460-9137aa7347da',
  'c3f4678d-5759-442b-8c26-4eb1cbacaabd',
  '3175700f-060f-4625-8ca1-3486a69fd3ce',
  '2da1073b-cd6b-42db-bcb8-d3d10c334989',
  '0121e60d-f754-4fa3-ba60-746efe78d6c8',
  'eab96013-6f87-456f-8399-8eeaa97de4a7',
  '4cce190d-1070-475d-9c54-7205c689e265',
  'df8ade11-31d8-4d76-aef9-08673f1eea2e',
  'e4f1eba2-0430-4335-a75f-98fd993802af',
  ...reportedFixtureOwners,
];

export const isGalleryOwnerEligible = (ownerId: string) =>
  !fixtureOwnerIds.includes(ownerId) &&
  (ownerId === adminGalleryOwner || !adminGalleryAliases.has(ownerId));

export const listCommunityBoards = (page: number) =>
  db.runtime().query(
    db.raw.sql`
      WITH eligible AS (
        SELECT o.id, o.revision, s.id AS "shareId", s.fingerprint,
          jsonb_array_length(o.document->'items') AS "animeCount",
          (o.document->>'updatedAt')::bigint AS "updatedAt",
          COALESCE(aliases.value, o.id) AS "galleryOwner"
        FROM "TierlistOwner" o
        LEFT JOIN jsonb_each_text(${galleryOwnerAliases}::jsonb) aliases ON aliases.key = o.id
        JOIN LATERAL (
          SELECT id, fingerprint FROM "TierlistShare"
          WHERE "ownerId" = o.id AND fingerprint LIKE ('v' || o.revision || '.%')
          ORDER BY id
          LIMIT 1
        ) s ON true
        WHERE jsonb_array_length(o.document->'items') > 0
          AND o.id <> ALL(string_to_array(${fixtureOwnerIds.join(',')}, ','))
          AND (aliases.value IS DISTINCT FROM ${adminGalleryOwner} OR o.id = ${adminGalleryOwner})
      ), latest AS (
        SELECT DISTINCT ON ("galleryOwner") *
        FROM eligible
        ORDER BY "galleryOwner", "updatedAt" DESC NULLS LAST, (id = "galleryOwner") DESC, id
      )
      SELECT latest.id, latest.revision, a."displayName", latest."shareId",
        latest.fingerprint, latest."animeCount"
      FROM latest
      LEFT JOIN "TierlistGoogleAccount" a ON a."ownerId" = latest."galleryOwner"
      ORDER BY (latest."galleryOwner" = ${adminGalleryOwner}) DESC,
        (latest."animeCount" >= 5) DESC,
        (a."ownerId" IS NOT NULL) DESC,
        latest.revision DESC,
        latest."animeCount" DESC,
        latest."updatedAt" DESC NULLS LAST,
        latest.id
      LIMIT ${communityPageSize + 1} OFFSET ${page * communityPageSize}
    `
      .returnsRow({
        id: 'pg/text@1',
        revision: 'pg/int4@1',
        displayName: { codecId: 'pg/text@1', nullable: true },
        shareId: { codecId: 'pg/text@1', nullable: true },
        fingerprint: { codecId: 'pg/text@1', nullable: true },
        animeCount: 'pg/int4@1',
      })
      .build(),
  );
