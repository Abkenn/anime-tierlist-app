'use client';

import { QueryClient, QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query';
import { useSetAtom } from 'jotai';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { communityPreviewSlugsAtom } from '@/app/_atoms/community-preview.atoms';
import { loadCommunityPage } from '@/app/_services/community-preview.actions';

type CommunityPageData = Awaited<ReturnType<typeof loadCommunityPage>>;

const gridClassName = 'grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3';

const CommunityCards = ({ initial }: { initial: CommunityPageData }) => {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } =
    useInfiniteQuery({
      queryKey: ['community-boards', initial.isAdmin],
      queryFn: ({ pageParam }) => loadCommunityPage(pageParam),
      initialPageParam: 0,
      initialData: { pages: [initial], pageParams: [0] },
      getNextPageParam: (last) => last.nextPage ?? undefined,
      staleTime: Number.POSITIVE_INFINITY,
    });
  const sentinel = useRef<HTMLDivElement>(null);
  const setPreviewSlugs = useSetAtom(communityPreviewSlugsAtom);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNextPage || isFetchingNextPage || isFetchNextPageError) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          void fetchNextPage({ cancelRefetch: false });
        }
      },
      { rootMargin: '320px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError]);

  const boards = useMemo(
    () => [
      ...new Map(
        data.pages.flatMap((page) => page.boards.map((board) => [board.shareId, board])),
      ).values(),
    ],
    [data.pages],
  );
  useEffect(() => {
    setPreviewSlugs(boards.map((board) => `${board.shareId}.${board.version}`));
  }, [boards, setPreviewSlugs]);

  if (boards.length === 0) {
    return <p>No tierlists yet.</p>;
  }

  return (
    <>
      <ul className={gridClassName}>
        {boards.map((board, index) => (
          <li key={board.shareId} className="min-w-0">
            <Link
              href={`/preview/${board.shareId}.${board.version}`}
              className="group block focus-visible:outline-2 focus-visible:outline-offset-4"
              aria-label={`Preview tierlist with ${board.animeCount} anime`}
            >
              <Image
                src={`/api/tierlist-preview/${board.shareId}/image?thumbnail=1&v=${board.version}`}
                alt=""
                width={480}
                height={300}
                unoptimized
                loading={index === 0 ? 'eager' : 'lazy'}
                fetchPriority={index === 0 ? 'high' : undefined}
                className="aspect-8/5 w-full border border-divider bg-muted object-contain group-hover:border-foreground"
              />
              <div className="pt-2">
                {board.admin?.displayName && <p>{board.admin.displayName}</p>}
                <p className="text-sm text-muted-foreground">
                  {board.animeCount} anime{board.admin && ` · Revision ${board.admin.revision}`}
                </p>
                {board.admin && (
                  <p className="break-all font-mono text-xs text-muted-foreground">
                    {board.admin.id}
                  </p>
                )}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <div ref={sentinel} className="mt-6 text-sm">
        {isFetchingNextPage && <p role="status">Loading more tierlists…</p>}
        {isFetchNextPageError && (
          <button type="button" onClick={() => void fetchNextPage()} className="underline">
            Retry loading tierlists
          </button>
        )}
      </div>
    </>
  );
};

export const CommunityGrid = ({ initial }: { initial: CommunityPageData }) => {
  const [client] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={client}>
      <CommunityCards initial={initial} />
    </QueryClientProvider>
  );
};
