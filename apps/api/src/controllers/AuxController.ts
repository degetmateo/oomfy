import { Request, Response, NextFunction } from 'express';
import { LIMITS } from '@oomfy/shared';
import { KlipyAdapter } from '../infrastructure/adapters/KlipyAdapter.js';
import { UrlPreviewAdapter } from '../infrastructure/adapters/UrlPreviewAdapter.js';
import { MongoMemberRepository } from '../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { MongoFollowRepository } from '../infrastructure/repositories/mongo/MongoFollowRepository.js';
import { SuggestedMembersService } from '../services/users/SuggestedMembersService.js';
import { isSafePublicHttpUrl } from '../utils/UrlSecurityHelper.js';

export class AuxController {
  public static async searchGifs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = (req.query.q as string) || '';
      const limit = Number(req.query.limit) || 20;
      const gifs = await KlipyAdapter.search(q, limit);
      res.status(200).json({ success: true, data: gifs });
    } catch (err) { next(err); }
  }

  public static async getLinkPreview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const url = req.query.url as string;
      if (!url) { res.status(400).json({ success: false, message: 'URL requerida.' }); return; }
      if (!(await isSafePublicHttpUrl(url))) { res.status(400).json({ success: false, message: 'URL no permitida o insegura.' }); return; }
      const preview = await UrlPreviewAdapter.getPreview(url);
      res.status(200).json({ success: true, data: preview });
    } catch (err) { next(err); }
  }

  public static async getSuggestedMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const limit = Number(req.query.limit) || LIMITS.SUGGESTED_MEMBERS_ASIDE_LIMIT;
      const currentUserId = req.user?.id;
      const members = currentUserId
        ? await SuggestedMembersService.getSuggested(currentUserId, limit)
        : await MongoMemberRepository.findSuggested(limit);
      res.status(200).json({ success: true, data: members });
    } catch (err) { next(err); }
  }

  public static async searchUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = (req.query.q as string) || '';
      const limit = Number(req.query.limit) || 20;
      const users = await MongoMemberRepository.search(q, limit);
      const currentUserId = req.user?.id;
      if (currentUserId) {
        for (const u of users) u.is_following = await MongoFollowRepository.isFollowing(currentUserId, u.id);
      }
      res.status(200).json({ success: true, data: users });
    } catch (err) { next(err); }
  }
}
