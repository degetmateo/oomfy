import { describe, it, expect } from 'vitest';
import { AdminUserQueryBuilder } from '../src/services/admin/AdminUserQueryBuilder.js';

describe('AdminUserQueryBuilder', () => {
  it('builds basic select query on core PG columns without decorative fields or email', () => {
    const { sql, params } = AdminUserQueryBuilder.build({});
    expect(sql).toContain('SELECT m.id, m.username, m.role, m.status, inv.username AS invited_by_username, m.created_at');
    expect(sql).toContain('FROM members m LEFT JOIN members inv ON inv.id = m.invited_by_id');
    expect(sql).not.toContain('m.badges');
    expect(sql).not.toContain('m.name');
    expect(sql).not.toContain('email');
    expect(sql).toContain('ORDER BY m.created_at DESC');
    expect(params).toEqual([30, 0]);
  });

  it('builds query with search, Mongo matched IDs, role, status and date range', () => {
    const { sql, params } = AdminUserQueryBuilder.build({
      query: 'alice',
      queryMatchedIds: ['id-1', 'id-2'],
      role: 'admin',
      status: 'active',
      created_from: '2026-01-01',
      created_to: '2026-12-31',
      limit: 15,
      offset: 5,
    });

    expect(sql).toContain('WHERE');
    expect(sql).toContain('(m.username ILIKE $1 OR m.id = ANY($2::uuid[]))');
    expect(sql).not.toContain('email');
    expect(sql).toContain('m.role = $3');
    expect(sql).toContain('m.status = $4');
    expect(sql).toContain('m.created_at >= $5::timestamptz');
    expect(sql).toContain('m.created_at <= $6::timestamptz');
    expect(sql).toContain('LIMIT $7 OFFSET $8');
    expect(params).toEqual(['%alice%', ['id-1', 'id-2'], 'admin', 'active', '2026-01-01', '2026-12-31', 15, 5]);
  });

  it('builds query with nameMatchedIds and username filter', () => {
    const { sql, params } = AdminUserQueryBuilder.build({
      nameMatchedIds: ['uuid-bob-1'],
      username: 'bob_the_builder',
    });

    expect(sql).toContain('m.id = ANY($1::uuid[])');
    expect(sql).toContain('m.username ILIKE $2');
    expect(params).toEqual([['uuid-bob-1'], '%bob_the_builder%', 30, 0]);
  });
});
