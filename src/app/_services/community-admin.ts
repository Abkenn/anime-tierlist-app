import 'server-only';
import { adminGalleryOwner } from '@/app/_data/queries/community-owners';
import { getGoogleIdentity } from './google-session';

export const isCommunityAdmin = async () => {
  const identity = await getGoogleIdentity();
  const subject = process.env.COMMUNITY_ADMIN_GOOGLE_SUBJECT;
  return (
    identity !== null &&
    (subject ? identity.subject === subject : identity.ownerId === adminGalleryOwner)
  );
};
