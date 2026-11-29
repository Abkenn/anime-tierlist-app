import 'server-only';
import { getGoogleIdentity } from './google-session';

export const isCommunityAdmin = async () => {
  const identity = await getGoogleIdentity();
  const subject = process.env.COMMUNITY_ADMIN_GOOGLE_SUBJECT;
  return Boolean(subject && identity?.subject === subject);
};
