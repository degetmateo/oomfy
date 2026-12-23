import { PasskeyListResponse, PasskeySummary, sanitizePasskeyName } from '@oomfy/shared';
import { WebAuthnConfig } from '../../config/WebAuthnConfig.js';
import { TokenPayload } from '../../infrastructure/adapters/TokenService.js';
import { BackgroundTaskDispatcher } from '../../infrastructure/async/BackgroundTaskDispatcher.js';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { PostgresPasskeyRepository } from '../../infrastructure/repositories/postgres/PostgresPasskeyRepository.js';
import { AuthReauthService } from './AuthReauthService.js';
import { PasskeySecurityAlertHelper } from './PasskeySecurityAlertHelper.js';
import { encodePasskeyUserId } from './PasskeyRegistrationService.js';
import { BadRequestError, NotFoundError } from '../../errors/AppError.js';

export class PasskeyManagementService {
  public static async listForUser(userId: string): Promise<PasskeyListResponse> {
    const config = WebAuthnConfig.getConfig();
    const passkeys = await PostgresPasskeyRepository.findByUserId(userId);
    return {
      rpId: config.rpID,
      userId: encodePasskeyUserId(userId),
      passkeys: passkeys.map(PostgresPasskeyRepository.toSummary),
    };
  }

  public static async renameForUser(userId: string, id: string, rawName: string): Promise<PasskeySummary> {
    const cleanName = sanitizePasskeyName(rawName);
    if (!cleanName) {
      throw new BadRequestError('El nombre de la Passkey no puede estar vacío.');
    }
    const updated = await PostgresPasskeyRepository.updateName(id, userId, cleanName);
    if (!updated) {
      throw new NotFoundError('Passkey no encontrada.');
    }
    return PostgresPasskeyRepository.toSummary(updated);
  }

  public static async deleteForUser(user: TokenPayload, id: string): Promise<void> {
    AuthReauthService.assertRecentAuth(user);

    const existing = await PostgresPool.withTransaction(async (client) => {
      const record = await PostgresPasskeyRepository.findByIdAndUserId(id, user.id, client);
      if (!record) {
        throw new NotFoundError('Passkey no encontrada.');
      }

      const total = await PostgresPasskeyRepository.countByUserId(user.id, client);
      if (total <= 1) {
        const hasPassword = await PostgresPasskeyRepository.userHasPassword(user.id, client);
        if (!hasPassword) {
          throw new BadRequestError(
            'No puedes eliminar tu última Passkey sin otro método de acceso activo.'
          );
        }
      }

      await PostgresPasskeyRepository.deleteByIdAndUserId(id, user.id, client);
      return record;
    }, 'SERIALIZABLE');

    BackgroundTaskDispatcher.dispatch(`alert-passkey-removed-${user.id}-${existing.id}`, async () => {
      await PasskeySecurityAlertHelper.notifyPasskeyChange(user, 'removed', existing.name);
    });
  }
}
