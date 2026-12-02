import { connection } from 'next/server';
import { Suspense } from 'react';
import { communityPageSize } from '@/app/_data/queries/community';
import { readCommunityPage } from '@/app/_services/community-gallery';
import { CommunityGrid } from './community-grid';

export const metadata = {
  title: 'Community Anime Tierlists',
  description: 'Browse anime tierlists made by the community.',
  alternates: { canonical: '/all' },
  robots: { index: true, follow: true },
};

const placeholderKeys = Array.from({ length: communityPageSize }, (_, index) => `tile-${index}`);

const CommunitySkeleton = () => (
  <>
    <p role="status" className="sr-only">
      Loading tierlists...
    </p>
    <ul
      aria-hidden="true"
      className="grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3"
    >
      {placeholderKeys.map((key) => (
        <li key={key}>
          <div className="aspect-8/5 w-full border border-divider bg-muted" />
          <div className="mt-2 h-5 w-20 bg-muted" />
        </li>
      ))}
    </ul>
  </>
);

const CommunityBoards = async () => {
  await connection();
  const initial = await readCommunityPage(0);

  return (
    <CommunityGrid key={JSON.stringify([initial.isAdmin, initial.boards])} initial={initial} />
  );
};

const CommunityPage = () => (
  <main className="min-h-0 flex-1 overflow-y-auto">
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8">
      <h1 className="mb-6 text-2xl">Community tierlists</h1>
      <Suspense fallback={<CommunitySkeleton />}>
        <CommunityBoards />
      </Suspense>
    </div>
  </main>
);

export default CommunityPage;
