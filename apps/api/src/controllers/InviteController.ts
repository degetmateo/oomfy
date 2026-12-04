import { Request, Response, NextFunction } from 'express';
import { InviteCodeService } from '../services/invites/InviteCodeService.js';

export class InviteController {
  public static async getMyInvites(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await InviteCodeService.getMemberSummary(req.user!.id, req.user!.role as any);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async generateMyInvite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const code = await InviteCodeService.generateForMember({
        id: req.user!.id,
        username: req.user!.username,
        role: req.user!.role as any,
      });
      res.status(201).json({ success: true, data: code });
    } catch (err) {
      next(err);
    }
  }
}
