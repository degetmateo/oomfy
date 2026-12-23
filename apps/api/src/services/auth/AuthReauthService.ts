import crypto from 'crypto';
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/server';
import { AUTH_ERROR_CODES } from '@oomfy/shared';
import { WebAuthnConfig } from '../../config/WebAuthnConfig.js';
import { ChallengeStore } from '../../infrastructure/cache/ChallengeStore.js';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { TokenPayload, TokenService } from '../../infrastructure/adapters/TokenService.js';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { PostgresSessionRepository } from '../../infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { PostgresPasskeyRepository } from '../../infrastructure/repositories/postgres/PostgresPasskeyRepository.js';
import { BadRequestError, ForbiddenError, UnauthorizedError } from '../../errors/AppError.js';

export const REAUTH_MAX_AGE_SECONDS = 600;

export class AuthReauthService {
  public static isAuthTimeRecent(authTime?: number, nowSec = Math.floor(Date.now() / 1000)): boolean {
    if (typeof authTime !== 'number' || !Number.isFinite(authTime)) return false;
    return nowSec - authTime <= REAUTH_MAX_AGE_SECONDS && authTime <= nowSec + 30;
  }

  public static assertRecentAuth(user: TokenPayload): void {
    if (!this.isAuthTimeRecent(user.authTime)) {
      throw new ForbiddenError(
        'Debes confirmar tu identidad nuevamente para realizar esta acción sensible.',
        AUTH_ERROR_CODES.REQUIRE_REAUTH
      );
    }
  }

  private static async issueFreshAuthTime(user: TokenPayload): Promise<{ accessToken: string; authTime: number }> {
    const authTime = Math.floor(Date.now() / 1000);
    if (user.sessionId) {
      await PostgresSessionRepository.updateAuthTime(user.sessionId, user.id, new Date(authTime * 1000));
    }
    const { iat: _iat, iatMs: _iatMs, ...cleanPayload } = user;
    const accessToken = TokenService.generateAccessToken({ ...cleanPayload, authTime });
    return { accessToken, authTime };
  }

  public static async reauthWithPassword(
    user: TokenPayload,
    password: string
  ): Promise<{ accessToken: string; authTime: number }> {
    const { rows } = await PostgresPool.getInstance().query<{ id: string; password: string }>(
      `SELECT id, password FROM members WHERE id = $1 LIMIT 1`,
      [user.id]
    );
    const account = rows[0];
    if (!account) {
      throw new UnauthorizedError('Contraseña incorrecta.', AUTH_ERROR_CODES.REAUTH_FAILED);
    }
    const isValid = await PasswordHasher.compare(password, account.password);
    if (!isValid) {
      throw new UnauthorizedError('Contraseña incorrecta.', AUTH_ERROR_CODES.REAUTH_FAILED);
    }
    return this.issueFreshAuthTime(user);
  }

  public static async generatePasskeyReauthOptions(
    user: TokenPayload
  ): Promise<{ options: PublicKeyCredentialRequestOptionsJSON; challengeId: string }> {
    const passkeys = await PostgresPasskeyRepository.findByUserId(user.id);
    if (passkeys.length === 0) {
      throw new BadRequestError('No tienes Passkeys registradas para confirmar tu identidad.');
    }

    const config = WebAuthnConfig.getConfig();
    const options = await generateAuthenticationOptions({
      rpID: config.rpID,
      userVerification: 'required',
      allowCredentials: passkeys.map((pk) => ({
        id: pk.credential_id,
        transports: pk.transports as AuthenticatorTransport[],
      })),
    });

    const challengeId = crypto.randomBytes(24).toString('base64url');
    await ChallengeStore.save(`reauth:${challengeId}`, {
      challenge: options.challenge,
      type: 'reauth',
      userId: user.id,
      sessionId: user.sessionId,
      expectedUserVerification: 'required',
      createdAt: Date.now(),
    });

    return { options, challengeId };
  }

  public static async verifyPasskeyReauth(
    user: TokenPayload,
    challengeId: string,
    response: Record<string, unknown>
  ): Promise<{ accessToken: string; authTime: number }> {
    const stored = await ChallengeStore.consume(`reauth:${challengeId}`);
    if (
      !stored ||
      stored.type !== 'reauth' ||
      stored.userId !== user.id ||
      stored.sessionId !== user.sessionId
    ) {
      throw new BadRequestError('El desafío de reautenticación expiró o ya fue utilizado.');
    }

    const credId = typeof response?.id === 'string' ? response.id : '';
    if (!credId) {
      throw new UnauthorizedError('Credencial de Passkey inválida.', AUTH_ERROR_CODES.REAUTH_FAILED);
    }

    const passkey = await PostgresPasskeyRepository.findByCredentialId(credId);
    if (!passkey || passkey.user_id !== user.id) {
      throw new UnauthorizedError('La Passkey no pertenece a tu cuenta.', AUTH_ERROR_CODES.REAUTH_FAILED);
    }

    const config = WebAuthnConfig.getConfig();
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: response as unknown as AuthenticationResponseJSON,
        expectedChallenge: stored.challenge,
        expectedOrigin: config.expectedOrigins,
        expectedRPID: config.rpID,
        credential: {
          id: passkey.credential_id,
          publicKey: passkey.public_key,
          counter: passkey.counter,
          transports: passkey.transports as AuthenticatorTransport[],
        },
        requireUserVerification: stored.expectedUserVerification === 'required',
      });
    } catch (err) {
      if (err instanceof Error && /counter/i.test(err.message)) {
        console.warn(
          JSON.stringify({
            level: 'warn',
            event: 'webauthn_counter_anomaly',
            flow: 'reauth',
            passkeyId: passkey.id,
            userId: passkey.user_id,
            storedCounter: passkey.counter,
          })
        );
      }
      throw new UnauthorizedError('No se pudo verificar la Passkey.', AUTH_ERROR_CODES.REAUTH_FAILED);
    }

    if (!verification.verified) {
      throw new UnauthorizedError('No se pudo verificar la Passkey.', AUTH_ERROR_CODES.REAUTH_FAILED);
    }

    const updated = await PostgresPasskeyRepository.updateCounterAndLastUsed(
      passkey.id,
      verification.authenticationInfo.newCounter,
      verification.authenticationInfo.credentialBackedUp,
      verification.authenticationInfo.credentialDeviceType
    );
    if (!updated) {
      throw new UnauthorizedError('No se pudo verificar la Passkey.', AUTH_ERROR_CODES.REAUTH_FAILED);
    }
    return this.issueFreshAuthTime(user);
  }
}
