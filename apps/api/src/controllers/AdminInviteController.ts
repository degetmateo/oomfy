import { Request, Response, NextFunction } from 'express';
import { InviteCodeService } from '../services/invites/InviteCodeService.js';

export class AdminInviteController {
  public static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await InviteCodeService.listAdmin(req.query as any);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await InviteCodeService.createByAdmin(
        { id: req.user!.id, username: req.user!.username, role: req.user!.role as any },
        req.body
      );
      res.status(201).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async revoke(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await InviteCodeService.revokeByAdmin(req.params.id);
      res.status(200).json({ success: true, message: 'Código de invitación revocado.' });
    } catch (err) {
      next(err);
    }
  }

  public static async resetCooldown(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await InviteCodeService.resetCooldown(req.body?.user_id || null);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
}
