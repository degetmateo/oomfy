import crypto from 'crypto';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
  type PublicKeyCredentialCreationOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { LIMITS, PasskeySummary, sanitizePasskeyName } from '@oomfy/shared';
import { WebAuthnConfig } from '../../config/WebAuthnConfig.js';
import { ChallengeStore } from '../../infrastructure/cache/ChallengeStore.js';
import { TokenPayload } from '../../infrastructure/adapters/TokenService.js';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { PostgresPasskeyRepository } from '../../infrastructure/repositories/postgres/PostgresPasskeyRepository.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { TrustScoreService } from '../security/TrustScoreService.js';
import { AuthReauthService } from './AuthReauthService.js';
import { PasskeySecurityAlertHelper } from './PasskeySecurityAlertHelper.js';
import { BadRequestError, ConflictError } from '../../errors/AppError.js';

export function encodePasskeyUserId(userId: string): string {
  return Buffer.from(userId, 'utf8').toString('base64url');
}

export class PasskeyRegistrationService {
  public static async generateOptions(
    user: TokenPayload,
    promotion = false
  ): Promise<{ options: PublicKeyCredentialCreationOptionsJSON; challengeId: string }> {
    AuthReauthService.assertRecentAuth(user);

    const existing = await PostgresPasskeyRepository.findByUserId(user.id);
    if (existing.length >= LIMITS.PASSKEYS_MAX_PER_USER) {
      throw new BadRequestError(`Alcanzaste el límite máximo de ${LIMITS.PASSKEYS_MAX_PER_USER} Passkeys por cuenta.`);
    }

    const config = WebAuthnConfig.getConfig();
    const userID = Uint8Array.from(Buffer.from(user.id, 'utf8'));

    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpID,
      userID,
      userName: user.username,
      userDisplayName: user.name || user.username,
      attestationType: 'none',
      excludeCredentials: existing.map((pk) => ({
        id: pk.credential_id,
        transports: pk.transports as AuthenticatorTransport[],
      })),
      authenticatorSelection: {
        residentKey: 'required',
        requireResidentKey: true,
        userVerification: 'preferred',
        ...(promotion ? { authenticatorAttachment: 'platform' } : {}),
      },
    });

    const challengeId = crypto.randomBytes(24).toString('base64url');
    await ChallengeStore.save(`reg:${challengeId}`, {
      challenge: options.challenge,
      type: 'registration',
      userId: user.id,
      sessionId: user.sessionId,
      expectedUserVerification: 'preferred',
      createdAt: Date.now(),
    });

    return { options, challengeId };
  }

  public static async verifyAndSave(
    user: TokenPayload,
    challengeId: string,
    response: Record<string, unknown>,
    rawName?: string
  ): Promise<PasskeySummary> {
    AuthReauthService.assertRecentAuth(user);

    const stored = await ChallengeStore.consume(`reg:${challengeId}`);
    if (
      !stored ||
      stored.type !== 'registration' ||
      stored.userId !== user.id ||
      stored.sessionId !== user.sessionId
    ) {
      throw new BadRequestError('El desafío de registro expiró o ya fue utilizado.');
    }

    const config = WebAuthnConfig.getConfig();
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: response as unknown as RegistrationResponseJSON,
        expectedChallenge: stored.challenge,
        expectedOrigin: config.expectedOrigins,
        expectedRPID: config.rpID,
        requireUserVerification: stored.expectedUserVerification === 'required',
      });
    } catch {
      throw new BadRequestError('No se pudo verificar la respuesta de la Passkey.');
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw new BadRequestError('No se pudo verificar la Passkey.');
    }

    const { credential, credentialDeviceType, credentialBackedUp, aaguid } = verification.registrationInfo;
    const cleanName = rawName ? sanitizePasskeyName(rawName) || null : null;

    const saved = await PostgresPool.withTransaction(async (client) => {
      const count = await PostgresPasskeyRepository.countByUserId(user.id, client);
      if (count >= LIMITS.PASSKEYS_MAX_PER_USER) {
        throw new BadRequestError(`Alcanzaste el límite máximo de ${LIMITS.PASSKEYS_MAX_PER_USER} Passkeys por cuenta.`);
      }
      const duplicate = await PostgresPasskeyRepository.findByCredentialId(credential.id, client);
      if (duplicate) {
        throw new ConflictError('Esta Passkey ya se encuentra registrada.');
      }
      return PostgresPasskeyRepository.create(
        {
          userId: user.id,
          credentialId: credential.id,
          publicKey: credential.publicKey,
          counter: credential.counter,
          deviceType: credentialDeviceType,
          backedUp: credentialBackedUp,
          transports: credential.transports || [],
          aaguid: aaguid || null,
          name: cleanName,
        },
        client
      );
    }, 'SERIALIZABLE');

    BackgroundTaskDispatcher.dispatch(`trust-passkey-${user.id}`, async () => {
      await TrustScoreService.recordPasskeyRegistered(user.id);
    });
    BackgroundTaskDispatcher.dispatch(`alert-passkey-added-${user.id}-${saved.id}`, async () => {
      await PasskeySecurityAlertHelper.notifyPasskeyChange(user, 'added', cleanName);
    });

    return PostgresPasskeyRepository.toSummary(saved);
  }
}
