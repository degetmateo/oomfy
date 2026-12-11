import { Request, Response, NextFunction } from 'express';
import { RadioService } from '../services/radio/RadioService.js';

export class RadioController {
  public static async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const limit = Number(req.query.limit) || 12;
      const offset = Number(req.query.offset) || 0;
      const rooms = await RadioService.listActiveRooms(limit, offset);
      res.status(200).json({ success: true, data: rooms, serverTime: Date.now() });
    } catch (err) {
      next(err);
    }
  }

  public static async getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const room = await RadioService.getRoomState(req.params.roomId);
      res.status(200).json({ success: true, data: room, serverTime: Date.now() });
    } catch (err) {
      next(err);
    }
  }

  public static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const room = await RadioService.createRoom(req.user!, req.body);
      res.status(201).json({ success: true, data: room, serverTime: Date.now() });
    } catch (err) {
      next(err);
    }
  }

  public static async end(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const summary = await RadioService.endRoom(req.params.roomId, req.user!.id, 'host_ended');
      res.status(200).json({ success: true, data: summary, serverTime: Date.now() });
    } catch (err) {
      next(err);
    }
  }

  public static async addTrack(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { room, addedCount } = await RadioService.addTracksToQueue(req.params.roomId, req.user!, req.body);
      res.status(201).json({ success: true, data: room, addedCount, serverTime: Date.now() });
    } catch (err) {
      next(err);
    }
  }

  public static async removeTrack(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const room = await RadioService.removeTrackFromQueue(req.params.roomId, req.user!.id, req.params.itemId);
      res.status(200).json({ success: true, data: room, serverTime: Date.now() });
    } catch (err) {
      next(err);
    }
  }

  public static async control(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { roomId } = req.params;
      const { action, positionMs, loopEnabled, trackId } = req.body as {
        action: 'play' | 'pause' | 'skip' | 'previous' | 'seek' | 'toggle_loop' | 'track_ended';
        positionMs?: number;
        loopEnabled?: boolean;
        trackId?: string;
      };
      const uid = req.user!.id;
      const room =
        action === 'play'
          ? await RadioService.play(roomId, uid)
          : action === 'pause'
            ? await RadioService.pause(roomId, uid)
            : action === 'skip'
              ? await RadioService.skip(roomId, uid)
              : action === 'previous'
                ? await RadioService.previous(roomId, uid)
                : action === 'toggle_loop'
                  ? await RadioService.toggleLoop(roomId, uid, loopEnabled)
                  : action === 'track_ended'
                    ? await RadioService.handleTrackEnded(roomId, uid, trackId || '')
                    : await RadioService.seek(roomId, uid, positionMs ?? 0);
      res.status(200).json({ success: true, data: room, serverTime: Date.now() });
    } catch (err) {
      next(err);
    }
  }
}
