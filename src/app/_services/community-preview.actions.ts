'use server';

import { readCommunityPage } from './community-gallery';

export const loadCommunityPage = async (page: number) => {
  if (!Number.isSafeInteger(page) || page < 1 || page > 10_000) {
    throw new Error('Invalid gallery page.');
  }

  return readCommunityPage(page);
};
