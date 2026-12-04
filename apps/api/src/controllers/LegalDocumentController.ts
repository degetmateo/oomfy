import { Request, Response, NextFunction } from 'express';
import { LegalDocKey } from '@oomfy/shared';
import { LegalDocumentService } from '../services/legal/LegalDocumentService.js';

export class LegalDocumentController {
  public static async getPublic(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const key = req.params.key as LegalDocKey;
      const doc = await LegalDocumentService.getDocument(key);
      res.status(200).json({ success: true, data: doc });
    } catch (err) {
      next(err);
    }
  }

  public static async updateAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const key = req.params.key as LegalDocKey;
      const result = await LegalDocumentService.updateDocument(key, req.body, req.user!.username);
      res.status(200).json({
        success: true,
        data: result.document,
        reacceptance_requested: result.reacceptance_requested,
        message: 'Documento legal actualizado correctamente.',
      });
    } catch (err) {
      next(err);
    }
  }
}
