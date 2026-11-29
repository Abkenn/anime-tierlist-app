import 'server-only';
import { communityPageSize, listCommunityBoards } from '@/app/_data/queries/community';
import { tierlistShareVersion } from '@/app/_lib/tierlist-share-id';
import { isCommunityAdmin } from './community-admin';

export const readCommunityPage = async (page: number) => {
  const [rows, isAdmin] = await Promise.all([listCommunityBoards(page), isCommunityAdmin()]);

  return {
    boards: rows.slice(0, communityPageSize).flatMap((board) =>
      board.shareId && board.fingerprint
        ? [
            {
              shareId: board.shareId,
              version: tierlistShareVersion(board.fingerprint),
              animeCount: board.animeCount,
              admin: isAdmin
                ? { id: board.id, displayName: board.displayName, revision: board.revision }
                : null,
            },
          ]
        : [],
    ),
    isAdmin,
    nextPage: rows.length > communityPageSize && page < 10_000 ? page + 1 : null,
  };
};
