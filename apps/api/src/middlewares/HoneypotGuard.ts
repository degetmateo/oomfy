import { Request, Response, NextFunction } from 'express';
import { ClientInfoParser } from '../infrastructure/adapters/ClientInfoParser.js';

const HONEYPOT_FIELDS = ['website_url', 'hp_field'] as const;

export class HoneypotGuard {
  public static rejectIfTriggered(req: Request, res: Response, next: NextFunction): void {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      return next();
    }

    for (const field of HONEYPOT_FIELDS) {
      const value = body[field];
      if (typeof value === 'string' && value.trim().length > 0) {
        console.warn(JSON.stringify({
          level: 'warn',
          event: 'honeypot_triggered',
          field,
          ip: ClientInfoParser.extractClientIp(req),
          path: req.originalUrl || req.path,
        }));
        res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'No se pudo completar el registro. Verifica los datos ingresados.',
        });
        return;
      }
      if (field in body) {
        delete body[field];
      }
    }

    next();
  }
}
