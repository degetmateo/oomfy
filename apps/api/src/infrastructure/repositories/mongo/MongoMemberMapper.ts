import { PublicUser, UserStatus } from '@oomfy/shared';
import { MongoIdHelper } from './MongoIdHelper.js';

export type MemberUpsertInput = Partial<PublicUser> & {
  id: string;
  username: string;
  status?: UserStatus;
};

export class MongoMemberMapper {
  public static toDomain(doc: any): PublicUser {
    return {
      id: doc._id ? doc._id.toString() : doc.id,
      username: doc.username,
      name: doc.name || doc.username,
      role: doc.role || 'member',
      bio: doc.bio || null,
      pronouns: doc.pronouns || null,
      location: doc.location || null,
      link: doc.link || null,
      icon_url: doc.icon?.url || doc.icon_url || null,
      banner_url: doc.banner?.url || doc.banner_url || null,
      created_at: doc.created_at instanceof Date ? doc.created_at.toISOString() : doc.created_at || new Date().toISOString(),
      follower_count: Math.max(0, doc.follower_count || 0),
      followed_count: Math.max(0, doc.followed_count || 0),
      publication_count: Math.max(0, doc.publication_count || 0),
      terms_accepted: doc.terms_accepted === true,
      terms_accepted_at: doc.terms_accepted_at || null,
      topics_onboarded_at: doc.topics_onboarded_at || null,
      badges: Array.isArray(doc.badges) ? doc.badges : [],
      invited_by_username: doc.invited_by_username || null,
      chat_privacy: doc.chat_privacy === 'following' || doc.chat_privacy === 'none' ? doc.chat_privacy : 'everyone',
      notify_followers_on_connect: doc.notify_followers_on_connect !== false,
      pinned_publication_id: doc.pinned_publication_id ? String(doc.pinned_publication_id) : null,
      pinned_publication: null,
    };
  }

  public static buildUpsertOps(user: MemberUpsertInput) {
    const setFields: Record<string, any> = {
      id: String(user.id),
      username: user.username,
    };
    for (const key of ['name', 'role', 'status', 'bio', 'pronouns', 'location', 'link', 'created_at', 'terms_accepted', 'terms_accepted_at', 'topics_onboarded_at', 'badges', 'invited_by_username', 'chat_privacy', 'notify_followers_on_connect'] as const) {
      if (user[key] !== undefined) setFields[key] = user[key];
    }
    if (user.pinned_publication_id !== undefined) {
      setFields.pinned_publication_id = user.pinned_publication_id ? MongoIdHelper.toMongoId(user.pinned_publication_id) : null;
    }
    if (user.icon_url !== undefined) {
      setFields.icon_url = user.icon_url;
      if (user.icon_url) setFields['icon.url'] = user.icon_url;
      else setFields.icon = null;
    }
    if (user.banner_url !== undefined) {
      setFields.banner_url = user.banner_url;
      if (user.banner_url) setFields['banner.url'] = user.banner_url;
      else setFields.banner = null;
    }

    const onInsertFields: Record<string, any> = {
      _id: MongoIdHelper.toMongoId(user.id),
      follower_count: 0,
      followed_count: 0,
      publication_count: 0,
    };
    if (setFields.name === undefined) onInsertFields.name = user.name || user.username;
    if (setFields.role === undefined) onInsertFields.role = user.role || 'member';
    if (setFields.status === undefined) onInsertFields.status = 'active';
    if (setFields.created_at === undefined) onInsertFields.created_at = new Date().toISOString();
    if (setFields.terms_accepted === undefined) onInsertFields.terms_accepted = false;
    if (setFields.badges === undefined) onInsertFields.badges = [];
    if (setFields.chat_privacy === undefined) onInsertFields.chat_privacy = 'everyone';
    if (setFields.notify_followers_on_connect === undefined) onInsertFields.notify_followers_on_connect = true;

    return { $set: setFields, $setOnInsert: onInsertFields };
  }
}
