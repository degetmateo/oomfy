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
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { PostgresPasskeyRepository } from '../../infrastructure/repositories/postgres/PostgresPasskeyRepository.js';
import { SystemSettingsService } from '../admin/SystemSettingsService.js';
import { AuthSessionIssuer, IssuedSessionResult } from './AuthSessionIssuer.js';
import { ForbiddenError, UnauthorizedError } from '../../errors/AppError.js';

export class PasskeyLoginService {
  public static async generateOptions(): Promise<{
    options: PublicKeyCredentialRequestOptionsJSON;
    challengeId: string;
  }> {
    const config = WebAuthnConfig.getConfig();
    const options = await generateAuthenticationOptions({
      rpID: config.rpID,
      allowCredentials: [],
      userVerification: 'preferred',
    });

    const challengeId = crypto.randomBytes(24).toString('base64url');
    await ChallengeStore.save(`auth:${challengeId}`, {
      challenge: options.challenge,
      type: 'authentication',
      expectedUserVerification: 'preferred',
      createdAt: Date.now(),
    });

    return { options, challengeId };
  }

  public static async verifyAndIssueSession(
    challengeId: string,
    response: Record<string, unknown>,
    ip: string,
    platform?: string
  ): Promise<IssuedSessionResult> {
    const stored = await ChallengeStore.consume(`auth:${challengeId}`);
    if (!stored || stored.type !== 'authentication') {
      throw new UnauthorizedError('El desafío de autenticación expiró o ya fue utilizado.');
    }

    const credentialId = typeof response?.id === 'string' ? response.id : '';
    if (!credentialId) {
      throw new UnauthorizedError('Credenciales de Passkey inválidas.');
    }

    const passkey = await PostgresPasskeyRepository.findByCredentialId(credentialId);
    if (!passkey) {
      throw new UnauthorizedError('Credenciales de Passkey inválidas.');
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
            flow: 'login',
            passkeyId: passkey.id,
            userId: passkey.user_id,
            storedCounter: passkey.counter,
          })
        );
      }
      throw new UnauthorizedError('Credenciales de Passkey inválidas.');
    }

    if (!verification.verified) {
      throw new UnauthorizedError('Credenciales de Passkey inválidas.');
    }

    const user = await PostgresUserRepository.findById(passkey.user_id);
    if (!user) {
      throw new UnauthorizedError('Credenciales de Passkey inválidas.');
    }
    if ((user.role === 'admin' || user.role === 'mod') && !verification.authenticationInfo.userVerified) {
      throw new UnauthorizedError(
        'Las cuentas con privilegios requieren verificación del dispositivo (PIN o biometría) en la Passkey.'
      );
    }
    if (user.status === 'pending') {
      throw new ForbiddenError('Debes activar tu cuenta antes de iniciar sesión. Revisa tu correo.');
    }
    if (user.status === 'suspended') {
      throw new ForbiddenError(
        'Esta cuenta ha sido suspendida por incumplimiento de términos.',
        AUTH_ERROR_CODES.ACCOUNT_SUSPENDED
      );
    }

    const settings = await SystemSettingsService.getSettings();
    if (settings.disable_signins && user.role !== 'admin') {
      throw new ForbiddenError('El inicio de sesión de usuarios está temporalmente deshabilitado por mantenimiento.');
    }

    const updated = await PostgresPasskeyRepository.updateCounterAndLastUsed(
      passkey.id,
      verification.authenticationInfo.newCounter,
      verification.authenticationInfo.credentialBackedUp,
      verification.authenticationInfo.credentialDeviceType
    );
    if (!updated) {
      console.warn(
        JSON.stringify({
          level: 'warn',
          event: 'webauthn_counter_anomaly',
          flow: 'login_update_conflict',
          passkeyId: passkey.id,
          userId: passkey.user_id,
          storedCounter: passkey.counter,
        })
      );
      throw new UnauthorizedError('Credenciales de Passkey inválidas.');
    }
    return AuthSessionIssuer.issueSession({
      user,
      ip,
      platform,
      dispatchAgeBonus: true,
    });
  }
}
