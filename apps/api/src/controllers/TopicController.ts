import { Request, Response, NextFunction } from 'express';
import { TopicOnboardingService } from '../services/topics/TopicOnboardingService.js';

export class TopicController {
  public static async list(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const topics = await TopicOnboardingService.listCatalog();
      res.status(200).json({ success: true, data: topics });
    } catch (err) {
      next(err);
    }
  }

  public static async getMine(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await TopicOnboardingService.getMyTopics(req.user!.id);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  public static async updateInterests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await TopicOnboardingService.updateInterests(req.user!.id, req.body);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}
