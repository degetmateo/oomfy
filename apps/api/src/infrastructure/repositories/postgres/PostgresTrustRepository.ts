import { v7 as uuidv7 } from 'uuid';
import { TRUST_CONFIG } from '@oomfy/shared';
import { PostgresPool } from '../../database/postgres/PostgresPool.js';

export interface UserTrustProfile {
  user_id: string;
  trust_score: number;
  is_shadowbanned: boolean;
  requires_step_up: boolean;
  last_trust_evaluation_at: string;
}

export interface TrustEventRecord {
  id: string;
  user_id: string;
  event_type: string;
  score_delta: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ApplyScoreDeltaParams {
  userId: string;
  eventType: string;
  delta: number;
  metadata?: Record<string, unknown>;
  clearStepUp?: boolean;
  forceShadowban?: boolean;
  oncePerEventType?: boolean;
}

function clampScore(score: number): number {
  return Math.max(TRUST_CONFIG.MIN_SCORE, Math.min(TRUST_CONFIG.MAX_SCORE, Math.round(score)));
}

export class PostgresTrustRepository {
  public static async ensureAndGet(userId: string): Promise<UserTrustProfile> {
    const pool = PostgresPool.getInstance();
    await pool.query(
      `INSERT INTO user_trust_profiles (user_id, trust_score, is_shadowbanned, requires_step_up)
       VALUES ($1, $2, FALSE, FALSE)
       ON CONFLICT (user_id) DO NOTHING`,
      [userId, TRUST_CONFIG.DEFAULT_SCORE]
    );
    const { rows } = await pool.query<UserTrustProfile>(
      `SELECT user_id, trust_score, is_shadowbanned, requires_step_up, last_trust_evaluation_at
       FROM user_trust_profiles WHERE user_id = $1 LIMIT 1`,
      [userId]
    );
    return rows[0];
  }

  public static async applyScoreDelta(params: ApplyScoreDeltaParams): Promise<UserTrustProfile> {
    return PostgresPool.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO user_trust_profiles (user_id, trust_score, is_shadowbanned, requires_step_up)
         VALUES ($1, $2, FALSE, FALSE)
         ON CONFLICT (user_id) DO NOTHING`,
        [params.userId, TRUST_CONFIG.DEFAULT_SCORE]
      );
      const { rows } = await client.query<UserTrustProfile>(
        `SELECT user_id, trust_score, is_shadowbanned, requires_step_up, last_trust_evaluation_at
         FROM user_trust_profiles WHERE user_id = $1 FOR UPDATE`,
        [params.userId]
      );
      const current = rows[0];
      if (params.oncePerEventType) {
        const existingEvent = await client.query(
          'SELECT 1 FROM trust_events WHERE user_id = $1 AND event_type = $2 LIMIT 1',
          [params.userId, params.eventType]
        );
        if (existingEvent.rows.length > 0) {
          return current;
        }
      }
      const nextScore = clampScore(current.trust_score + params.delta);
      const nextStepUp = params.clearStepUp ? false : (current.requires_step_up || nextScore < TRUST_CONFIG.STEP_UP_THRESHOLD);
      const nextShadowban = params.forceShadowban !== undefined
        ? params.forceShadowban
        : (current.is_shadowbanned || nextScore < TRUST_CONFIG.SHADOWBAN_THRESHOLD);

      const updated = await client.query<UserTrustProfile>(
        `UPDATE user_trust_profiles
         SET trust_score = $2,
             requires_step_up = $3,
             is_shadowbanned = $4,
             last_trust_evaluation_at = NOW(),
             updated_at = NOW()
         WHERE user_id = $1
         RETURNING user_id, trust_score, is_shadowbanned, requires_step_up, last_trust_evaluation_at`,
        [params.userId, nextScore, nextStepUp, nextShadowban]
      );

      await client.query(
        `INSERT INTO trust_events (id, user_id, event_type, score_delta, metadata)
         VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [uuidv7(), params.userId, params.eventType, params.delta, JSON.stringify(params.metadata || {})]
      );

      return updated.rows[0];
    });
  }

  public static async hasEvent(userId: string, eventType: string): Promise<boolean> {
    const { rows } = await PostgresPool.getInstance().query(
      'SELECT 1 FROM trust_events WHERE user_id = $1 AND event_type = $2 LIMIT 1',
      [userId, eventType]
    );
    return rows.length > 0;
  }

  public static async hasRecentNegativeEvents(userId: string, sinceDays = 7): Promise<boolean> {
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT 1 FROM trust_events
       WHERE user_id = $1 AND score_delta < 0 AND created_at > NOW() - ($2::int * INTERVAL '1 day')
       LIMIT 1`,
      [userId, sinceDays]
    );
    return rows.length > 0;
  }

  public static async sumEventDelta(userId: string, eventType: string): Promise<number> {
    const { rows } = await PostgresPool.getInstance().query(
      `SELECT COALESCE(SUM(score_delta), 0)::int AS total
       FROM trust_events WHERE user_id = $1 AND event_type = $2`,
      [userId, eventType]
    );
    return Number(rows[0]?.total ?? 0);
  }

  public static async listEvents(userId: string, limit = 50): Promise<TrustEventRecord[]> {
    const { rows } = await PostgresPool.getInstance().query<TrustEventRecord>(
      `SELECT id, user_id, event_type, score_delta, metadata, created_at
       FROM trust_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [userId, Math.min(Math.max(1, limit), 100)]
    );
    return rows;
  }
}
