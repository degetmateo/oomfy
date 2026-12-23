import { v7 as uuidv7 } from 'uuid';
import { PasskeyDeviceType, PasskeySummary } from '@oomfy/shared';
import { PgExecutor, PostgresPool } from '../../database/postgres/PostgresPool.js';

export interface PasskeyRecord {
  id: string;
  user_id: string;
  credential_id: string;
  public_key: Uint8Array<ArrayBuffer>;
  counter: number;
  device_type: PasskeyDeviceType;
  backed_up: boolean;
  transports: string[];
  aaguid: string | null;
  name: string | null;
  created_at: string;
  last_used_at: string | null;
}

export interface CreatePasskeyData {
  userId: string;
  credentialId: string;
  publicKey: Uint8Array;
  counter: number;
  deviceType: PasskeyDeviceType;
  backedUp: boolean;
  transports?: string[];
  aaguid?: string | null;
  name?: string | null;
}

interface RawPasskeyRow {
  id: string;
  user_id: string;
  credential_id: string;
  public_key: Buffer | Uint8Array;
  counter: string | number;
  device_type: PasskeyDeviceType;
  backed_up: boolean;
  transports: string[] | null;
  aaguid: string | null;
  name: string | null;
  created_at: string | Date;
  last_used_at: string | Date | null;
}

const SELECT_COLUMNS =
  'id, user_id, credential_id, public_key, counter, device_type, backed_up, transports, aaguid, name, created_at, last_used_at';

function mapRow(row: RawPasskeyRow): PasskeyRecord {
  const keyBytes = Uint8Array.from(row.public_key);
  return {
    id: row.id,
    user_id: row.user_id,
    credential_id: row.credential_id,
    public_key: keyBytes,
    counter: Number(row.counter ?? 0),
    device_type: row.device_type,
    backed_up: Boolean(row.backed_up),
    transports: Array.isArray(row.transports) ? row.transports : [],
    aaguid: row.aaguid || null,
    name: row.name || null,
    created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    last_used_at:
      row.last_used_at == null
        ? null
        : row.last_used_at instanceof Date
          ? row.last_used_at.toISOString()
          : String(row.last_used_at),
  };
}

export class PostgresPasskeyRepository {
  public static toSummary(record: PasskeyRecord): PasskeySummary {
    return {
      id: record.id,
      credential_id: record.credential_id,
      name: record.name,
      device_type: record.device_type,
      backed_up: record.backed_up,
      transports: record.transports,
      aaguid: record.aaguid,
      created_at: record.created_at,
      last_used_at: record.last_used_at,
    };
  }

  public static async create(data: CreatePasskeyData, client?: PgExecutor): Promise<PasskeyRecord> {
    const id = uuidv7();
    const executor = client ?? PostgresPool.getInstance();
    const { rows } = await executor.query<RawPasskeyRow>(
      `INSERT INTO user_passkeys (id, user_id, credential_id, public_key, counter, device_type, backed_up, transports, aaguid, name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
       RETURNING ${SELECT_COLUMNS}`,
      [
        id,
        data.userId,
        data.credentialId,
        Buffer.from(data.publicKey),
        Math.max(0, Math.floor(data.counter)),
        data.deviceType,
        data.backedUp,
        JSON.stringify(data.transports || []),
        data.aaguid || null,
        data.name || null,
      ]
    );
    return mapRow(rows[0]);
  }

  public static async findByUserId(userId: string, client?: PgExecutor): Promise<PasskeyRecord[]> {
    const executor = client ?? PostgresPool.getInstance();
    const { rows } = await executor.query<RawPasskeyRow>(
      `SELECT ${SELECT_COLUMNS} FROM user_passkeys WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );
    return rows.map(mapRow);
  }

  public static async findByCredentialId(credentialId: string, client?: PgExecutor): Promise<PasskeyRecord | null> {
    const executor = client ?? PostgresPool.getInstance();
    const { rows } = await executor.query<RawPasskeyRow>(
      `SELECT ${SELECT_COLUMNS} FROM user_passkeys WHERE credential_id = $1 LIMIT 1`,
      [credentialId]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  public static async findByIdAndUserId(id: string, userId: string, client?: PgExecutor): Promise<PasskeyRecord | null> {
    const executor = client ?? PostgresPool.getInstance();
    const { rows } = await executor.query<RawPasskeyRow>(
      `SELECT ${SELECT_COLUMNS} FROM user_passkeys WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [id, userId]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  public static async updateCounterAndLastUsed(
    id: string,
    newCounter: number,
    backedUp?: boolean,
    deviceType?: PasskeyDeviceType
  ): Promise<boolean> {
    const safeCounter = Math.max(0, Math.floor(newCounter));
    const { rowCount } = await PostgresPool.getInstance().query(
      `UPDATE user_passkeys
       SET counter = $2,
           backed_up = COALESCE($3, backed_up),
           device_type = COALESCE($4, device_type),
           last_used_at = NOW()
       WHERE id = $1
         AND (($2 = 0 AND counter = 0) OR $2 > counter)`,
      [id, safeCounter, backedUp ?? null, deviceType ?? null]
    );
    return (rowCount ?? 0) > 0;
  }

  public static async updateName(id: string, userId: string, name: string): Promise<PasskeyRecord | null> {
    const { rows } = await PostgresPool.getInstance().query<RawPasskeyRow>(
      `UPDATE user_passkeys SET name = $3 WHERE id = $1 AND user_id = $2 RETURNING ${SELECT_COLUMNS}`,
      [id, userId, name]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  }

  public static async deleteByIdAndUserId(id: string, userId: string, client?: PgExecutor): Promise<boolean> {
    const executor = client ?? PostgresPool.getInstance();
    const { rowCount } = await executor.query(
      `DELETE FROM user_passkeys WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return (rowCount ?? 0) > 0;
  }

  public static async countByUserId(userId: string, client?: PgExecutor): Promise<number> {
    const executor = client ?? PostgresPool.getInstance();
    const { rows } = await executor.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM user_passkeys WHERE user_id = $1`,
      [userId]
    );
    return Number(rows[0]?.count ?? 0);
  }

  public static async userHasPassword(userId: string, client?: PgExecutor): Promise<boolean> {
    const executor = client ?? PostgresPool.getInstance();
    const { rows } = await executor.query<{ has_password: boolean }>(
      `SELECT (password IS NOT NULL AND LENGTH(TRIM(password)) > 0) AS has_password
       FROM members WHERE id = $1 LIMIT 1`,
      [userId]
    );
    return Boolean(rows[0]?.has_password);
  }
}
