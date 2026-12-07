import { Request, Response, NextFunction } from 'express';
import { CreateThreadService } from '../services/publications/CreateThreadService.js';

export class PublicationThreadController {
  private static groupFilesByIndex(rawFiles: Express.Multer.File[] | Record<string, Express.Multer.File[]> | undefined): Map<number, Express.Multer.File[]> {
    const map = new Map<number, Express.Multer.File[]>();
    if (!rawFiles || Array.isArray(rawFiles)) return map;
    for (const [field, files] of Object.entries(rawFiles)) {
      const match = /^images_(\d+)$/.exec(field);
      if (!match || !Array.isArray(files) || files.length === 0) continue;
      map.set(Number.parseInt(match[1], 10), files);
    }
    return map;
  }

  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filesByIndex = PublicationThreadController.groupFilesByIndex(req.files as any);
      const rawKey = req.header('idempotency-key')?.trim();
      const idempotencyKey = rawKey ? rawKey.slice(0, 128) : undefined;
      const result = await CreateThreadService.execute(req.body, req.user as any, filesByIndex, idempotencyKey);
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  }
}
