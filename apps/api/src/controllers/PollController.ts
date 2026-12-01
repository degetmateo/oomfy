import { Request, Response, NextFunction } from 'express';
import { PollVoteService } from '../services/publications/PollVoteService.js';

export class PollController {
  public static async vote(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const poll = await PollVoteService.vote(req.params.id, req.user!.id, req.body.option_id);
      res.status(200).json({ success: true, data: poll });
    } catch (err) {
      next(err);
    }
  }
}
