import { Request, Response, NextFunction } from 'express';
import { ClientInfoParser } from '../infrastructure/adapters/ClientInfoParser.js';
import { PasskeyRegistrationService } from '../services/auth/PasskeyRegistrationService.js';
import { PasskeyLoginService } from '../services/auth/PasskeyLoginService.js';
import { PasskeyManagementService } from '../services/auth/PasskeyManagementService.js';
import { AuthReauthService } from '../services/auth/AuthReauthService.js';
import { AuthCookieHelper } from './AuthCookieHelper.js';

function extractClientMeta(req: Request): { ip: string; platform: string } {
  const ip = ClientInfoParser.extractClientIp(req);
  const displayMode = req.headers['x-oomfy-client-mode'] as string | undefined;
  const secChUa = req.headers['sec-ch-ua'] as string | undefined;
  const platform = ClientInfoParser.parseDevicePlatform(req.headers['user-agent'], displayMode, secChUa);
  return { ip, platform };
}

export class PasskeyController {
  public static async registerOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await PasskeyRegistrationService.generateOptions(req.user!, Boolean(req.body?.promotion));
      res.status(200).json({ success: true, options: result.options, challengeId: result.challengeId });
    } catch (err) {
      next(err);
    }
  }

  public static async registerVerify(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const passkey = await PasskeyRegistrationService.verifyAndSave(
        req.user!,
        req.body.challengeId,
        req.body.response,
        req.body.name
      );
      res.status(201).json({ success: true, passkey });
    } catch (err) {
      next(err);
    }
  }

  public static async loginOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      AuthCookieHelper.assertAllowedCookieOrigin(req);
      const result = await PasskeyLoginService.generateOptions();
      res.status(200).json({ success: true, options: result.options, challengeId: result.challengeId });
    } catch (err) {
      next(err);
    }
  }

  public static async loginVerify(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      AuthCookieHelper.assertAllowedCookieOrigin(req);
      const { ip, platform } = extractClientMeta(req);
      const result = await PasskeyLoginService.verifyAndIssueSession(
        req.body.challengeId,
        req.body.response,
        ip,
        platform
      );
      AuthCookieHelper.setRefreshCookie(res, result.refreshToken, req);
      res.status(200).json({
        success: true,
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        user: result.user,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await PasskeyManagementService.listForUser(req.user!.id);
      res.status(200).json({ success: true, data, passkeys: data.passkeys });
    } catch (err) {
      next(err);
    }
  }

  public static async rename(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const passkey = await PasskeyManagementService.renameForUser(req.user!.id, req.params.id, req.body.name);
      res.status(200).json({ success: true, passkey });
    } catch (err) {
      next(err);
    }
  }

  public static async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await PasskeyManagementService.deleteForUser(req.user!, req.params.id);
      res.status(200).json({ success: true, message: 'Passkey eliminada correctamente.' });
    } catch (err) {
      next(err);
    }
  }

  public static async reauthPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthReauthService.reauthWithPassword(req.user!, req.body.password);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }

  public static async reauthPasskeyOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthReauthService.generatePasskeyReauthOptions(req.user!);
      res.status(200).json({ success: true, options: result.options, challengeId: result.challengeId });
    } catch (err) {
      next(err);
    }
  }

  public static async reauthPasskeyVerify(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthReauthService.verifyPasskeyReauth(req.user!, req.body.challengeId, req.body.response);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
}
