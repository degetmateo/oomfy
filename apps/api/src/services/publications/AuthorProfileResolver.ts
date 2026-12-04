import { GrantableBadgeId } from '@oomfy/shared';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';

export class AuthorProfileResolver {
  public static async resolve(user: { id: string; username: string; name: string; role: any }): Promise<{
    iconUrl: string | null;
    bannerUrl: string | null;
    badges: GrantableBadgeId[];
  }> {
    const authorProfile = await MongoMemberRepository.findById(user.id);
    const iconUrl = authorProfile?.icon_url || null;
    const bannerUrl = authorProfile?.banner_url || null;
    const badges: GrantableBadgeId[] = Array.isArray(authorProfile?.badges) ? authorProfile.badges : [];
    return { iconUrl, bannerUrl, badges };
  }
}
