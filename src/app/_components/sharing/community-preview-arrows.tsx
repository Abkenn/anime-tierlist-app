'use client';

import { useAtomValue } from 'jotai';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import { communityPreviewSlugsAtom } from '@/app/_atoms/community-preview.atoms';

const arrowClassName =
  'flex size-9 items-center justify-center hover:bg-accent focus-visible:outline-2';

export const CommunityPreviewArrows = ({ params }: { params: Promise<{ shareId: string }> }) => {
  const slugs = useAtomValue(communityPreviewSlugsAtom);
  const { shareId } = use(params);
  const index = slugs.indexOf(shareId);
  if (index < 0 || slugs.length < 2) {
    return null;
  }

  const previous = slugs[index - 1];
  const next = slugs[index + 1];

  return (
    <>
      {previous ? (
        <Link
          href={`/preview/${previous}`}
          replace
          scroll={false}
          aria-label="Previous tierlist"
          className={arrowClassName}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </Link>
      ) : (
        <span aria-hidden="true" className="size-9" />
      )}
      {next ? (
        <Link
          href={`/preview/${next}`}
          replace
          scroll={false}
          aria-label="Next tierlist"
          className={arrowClassName}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </Link>
      ) : (
        <span aria-hidden="true" className="size-9" />
      )}
    </>
  );
};
