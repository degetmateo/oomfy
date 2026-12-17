import { Request, Response, NextFunction } from 'express';
import { CreatePublicationService } from '../services/publications/CreatePublicationService.js';
import { QueryPublicationService } from '../services/publications/QueryPublicationService.js';
import { DeletePublicationService } from '../services/publications/DeletePublicationService.js';
import { ThreadUnmentionService } from '../services/publications/ThreadUnmentionService.js';
import { WeeklyTopPublicationService } from '../services/publications/WeeklyTopPublicationService.js';

export class PublicationController {
  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      const user = req.user!;
      const post = await CreatePublicationService.execute(req.body, user as any, files);
      res.status(201).json({ success: true, data: post });
    } catch (err) {
      next(err);
    }
  }

  public static async getFeed(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const feed = await QueryPublicationService.getFeed(req.query as any, req.user?.id);
      res.status(200).json({ success: true, data: feed });
    } catch (err) {
      next(err);
    }
  }

  public static async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id;
      const ancestorsLimit = req.query.ancestors_limit ? parseInt(String(req.query.ancestors_limit), 10) : 4;
      const result = await QueryPublicationService.getById(id, req.user?.id, ancestorsLimit);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  public static async getAncestors(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id;
      const beforeId = req.query.before_id ? String(req.query.before_id) : undefined;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 4;
      const result = await QueryPublicationService.getAncestors(id, req.user?.id, beforeId, limit);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  public static async getSubthread(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const mode = req.query.mode === 'author' ? 'author' : 'subthread';
      const offset = Number(req.query.offset) || 0;
      const limit = Number(req.query.limit) || 5;
      const result = await QueryPublicationService.getSubthread(req.params.id, req.user?.id, mode, offset, limit);
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }

  public static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id;
      const result = await DeletePublicationService.execute(id, req.user!);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }

  public static async unmention(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await ThreadUnmentionService.execute(req.params.id, req.user!);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }

  public static async getWeeklyTop(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await WeeklyTopPublicationService.getWeeklyTop(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
}

