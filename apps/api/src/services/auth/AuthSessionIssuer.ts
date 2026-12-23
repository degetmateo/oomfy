import { v7 as uuidv7 } from 'uuid';
import { CoreUserIdentity } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresSessionRepository } from '../../infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { TokenService } from '../../infrastructure/adapters/TokenService.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { TrustScoreService } from '../security/TrustScoreService.js';

export interface IssueSessionOptions {
  user: CoreUserIdentity;
  ip: string;
  platform?: string;
  alwaysSyncProfile?: boolean;
  dispatchAgeBonus?: boolean;
}

export interface IssuedSessionResult {
  accessToken: string;
  refreshToken: string;
  user: Record<string, unknown>;
}

export class AuthSessionIssuer {
  public static async issueSession(options: IssueSessionOptions): Promise<IssuedSessionResult> {
    const { user, ip, platform, alwaysSyncProfile = false, dispatchAgeBonus = false } = options;

    let publicProfile = alwaysSyncProfile ? null : await MongoMemberRepository.findById(user.id);
    if (!publicProfile) {
      const rawProfile = await MongoMemberRepository.findRawById(user.id).catch(() => null);
      await MongoMemberRepository.createOrUpdate({
        id: user.id,
        username: user.username,
        name: rawProfile?.name || user.username,
        role: user.role,
        status: 'active',
        terms_accepted: Boolean(user.terms_accepted),
        terms_accepted_at: user.terms_accepted_at || null,
        badges: rawProfile?.badges || [],
        invited_by_username: user.invited_by_username || null,
      });
      publicProfile = await MongoMemberRepository.findById(user.id);
    }

    const sessionId = uuidv7();
    const authTime = Math.floor(Date.now() / 1000);
    const tokenPayload = {
      id: user.id,
      username: user.username,
      name: publicProfile?.name || user.username,
      email: user.email,
      role: user.role,
      sessionId,
      authTime,
    };

    const accessToken = TokenService.generateAccessToken(tokenPayload);
    const refreshToken = TokenService.generateRefreshToken(tokenPayload);

    await PostgresSessionRepository.create({
      id: sessionId,
      user_id: user.id,
      ip,
      platform: platform || 'Web',
      token: refreshToken,
      authTime: new Date(authTime * 1000),
    });

    if (dispatchAgeBonus) {
      BackgroundTaskDispatcher.dispatch(`trust-age-${user.id}`, async () => {
        await TrustScoreService.evaluateAccountAgeBonus(user.id);
      });
    }

    return {
      accessToken,
      refreshToken,
      user: { ...tokenPayload, ...publicProfile },
    };
  }
}
