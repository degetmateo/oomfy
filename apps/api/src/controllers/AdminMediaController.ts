import { NextFunction, Request, Response } from 'express';
import { AdminMediaMigrationService } from '../services/admin/AdminMediaMigrationService.js';

export class AdminMediaController {
  public static async getStats(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await AdminMediaMigrationService.getStats();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async listJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await AdminMediaMigrationService.listJobs(req.query as any);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async retryFailed(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await AdminMediaMigrationService.retryAllFailed();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async retryJob(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await AdminMediaMigrationService.retryJob(req.params.id);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async runNow(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await AdminMediaMigrationService.runCycleNow();
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}
