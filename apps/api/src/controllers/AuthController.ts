import { Request, Response, NextFunction } from 'express';
import { SignupService } from '../services/auth/SignupService.js';
import { VerifyService } from '../services/auth/VerifyService.js';
import { SigninService } from '../services/auth/SigninService.js';
import { TokenRefreshService } from '../services/auth/TokenRefreshService.js';
import { ForgotPasswordService } from '../services/auth/ForgotPasswordService.js';
import { ForgotUsernameService } from '../services/auth/ForgotUsernameService.js';
import { ResetPasswordService } from '../services/auth/ResetPasswordService.js';
import { InviteCodeService } from '../services/invites/InviteCodeService.js';
import { ClientInfoParser } from '../infrastructure/adapters/ClientInfoParser.js';
import { TokenService } from '../infrastructure/adapters/TokenService.js';
import { PostgresSessionRepository } from '../infrastructure/repositories/postgres/PostgresSessionRepository.js';
import { AuthSessionValidator } from '../services/auth/AuthSessionValidator.js';
import { SocketGateway } from '../socket/SocketGateway.js';
import { AuthCookieHelper } from './AuthCookieHelper.js';
import { SigninAttemptTracker } from '../services/security/SigninAttemptTracker.js';
import { UnauthorizedError } from '../errors/AppError.js';

export class AuthController {
  public static async signup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await SignupService.execute(req.body);
      res.status(201).json({ success: true, ...result });
    } catch (err) { next(err); }
  }

  private static extractClientMeta(req: Request): { ip: string; platform: string } {
    const ip = ClientInfoParser.extractClientIp(req);
    const displayMode = req.headers['x-oomfy-client-mode'] as string | undefined;
    const secChUa = req.headers['sec-ch-ua'] as string | undefined;
    const platform = ClientInfoParser.parseDevicePlatform(req.headers['user-agent'], displayMode, secChUa);
    return { ip, platform };
  }

  public static async verify(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { ip, platform } = AuthController.extractClientMeta(req);
      const result = await VerifyService.execute(req.body.token, ip, platform);
      AuthCookieHelper.setRefreshCookie(res, result.refreshToken, req);
      res.status(200).json({ success: true, accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user });
    } catch (err) { next(err); }
  }

  public static async signin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      AuthCookieHelper.assertAllowedCookieOrigin(req);
    } catch (err) { return next(err); }
    const { ip, platform } = AuthController.extractClientMeta(req);
    const identifier = typeof req.body?.username === 'string' ? req.body.username : '';
    try {
      const result = await SigninService.execute(req.body, ip, platform);
      await SigninAttemptTracker.clearFailures(ip, identifier).catch(() => {});
      AuthCookieHelper.setRefreshCookie(res, result.refreshToken, req);
      res.status(200).json({ success: true, accessToken: result.accessToken, refreshToken: result.refreshToken, user: result.user });
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        await SigninAttemptTracker.recordFailure(ip, identifier).catch(() => {});
      }
      next(err);
    }
  }

  public static async refreshToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      AuthCookieHelper.assertAllowedCookieOrigin(req);
      const meta = AuthController.extractClientMeta(req);
      const result = await TokenRefreshService.executeAny(AuthCookieHelper.extractRefreshCandidates(req), meta);
      AuthCookieHelper.setRefreshCookie(res, result.refreshToken, req);
      res.status(200).json({ success: true, accessToken: result.accessToken, refreshToken: result.refreshToken });
    } catch (err) { next(err); }
  }

  public static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      AuthCookieHelper.assertAllowedCookieOrigin(req);
    } catch (err) { return next(err); }
    const candidates = AuthCookieHelper.extractRefreshCandidates(req);
    const accessToken = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : undefined;
    try {
      if (accessToken) {
        const decoded = TokenService.verifyAccessToken(accessToken);
        if (decoded.sessionId) {
          AuthSessionValidator.revokeSession(decoded.sessionId);
          SocketGateway.disconnectSession(decoded.sessionId);
          await PostgresSessionRepository.deleteById(decoded.sessionId, decoded.id).catch(() => {});
        }
      }
    } catch {}
    for (const rt of candidates) {
      try {
        const sid = TokenService.verifyRefreshToken(rt).sessionId;
        if (sid) { AuthSessionValidator.revokeSession(sid); SocketGateway.disconnectSession(sid); }
      } catch {}
      await PostgresSessionRepository.deleteByToken(rt).catch(() => {});
    }
    AuthCookieHelper.clearRefreshCookie(res, req);
    res.setHeader('Clear-Site-Data', '"cookies"');
    res.status(200).json({ success: true, message: 'Sesión cerrada con éxito.' });
  }

  public static async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.status(200).json({ success: true, ...(await ForgotPasswordService.execute(req.body.username)) }); } catch (err) { next(err); }
  }
  public static async forgotUsername(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.status(200).json({ success: true, ...(await ForgotUsernameService.execute(req.body.email)) }); } catch (err) { next(err); }
  }
  public static async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.status(200).json({ success: true, ...(await ResetPasswordService.execute(req.body.token, req.body.new_password)) }); } catch (err) { next(err); }
  }
  public static async signupConfig(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try { res.status(200).json({ success: true, data: await InviteCodeService.getPublicSignupConfig() }); } catch (err) { next(err); }
  }
}
