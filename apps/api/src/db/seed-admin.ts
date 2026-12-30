import path from 'path';
import { pathToFileURL } from 'url';
import { v7 as uuidv7 } from 'uuid';
import { LIMITS, UsernameSchema } from '@oomfy/shared';
import { Environment } from '../config/Environment.js';
import { PasswordHasher } from '../infrastructure/adapters/PasswordHasher.js';
import { MongoDatabase } from '../infrastructure/database/mongo/MongoDatabase.js';
import { PostgresPool } from '../infrastructure/database/postgres/PostgresPool.js';
import { MongoMemberRepository } from '../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { PostgresUserRepository } from '../infrastructure/repositories/postgres/PostgresUserRepository.js';

export interface SeedAdminOptions {
  username: string;
  email: string;
  password: string;
  name: string;
  allowProduction: boolean;
}

export interface SeedAdminResult {
  id: string;
  username: string;
  email: string;
  role: 'admin';
  action: 'created' | 'updated';
}

function getArgValue(args: string[], prefix: string): string | undefined {
  const match = args.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : undefined;
}

function resolveOptions(overrides: Partial<SeedAdminOptions> = {}, args: string[] = []): SeedAdminOptions {
  const username = (overrides.username ?? getArgValue(args, '--username=') ?? process.env.SEED_ADMIN_USERNAME ?? 'oomfy_admin').trim().toLowerCase();
  const email = (overrides.email ?? getArgValue(args, '--email=') ?? process.env.SEED_ADMIN_EMAIL ?? 'admin@oomfy.local').trim().toLowerCase();
  const password = overrides.password ?? getArgValue(args, '--password=') ?? process.env.SEED_ADMIN_PASSWORD ?? 'Admin1234!';
  const name = (overrides.name ?? getArgValue(args, '--name=') ?? process.env.SEED_ADMIN_NAME ?? 'Admin').trim();
  const allowProduction = overrides.allowProduction ?? (args.includes('--force') || process.env.SEED_ADMIN_ALLOW_PROD === 'true');
  return { username, email, password, name: name || username, allowProduction };
}

function validateOptions(opts: SeedAdminOptions): void {
  if (Environment.isProduction() && !opts.allowProduction) {
    throw new Error('Refusing to seed admin in production without --force or SEED_ADMIN_ALLOW_PROD=true.');
  }
  const parsedUsername = UsernameSchema.safeParse(opts.username);
  if (!parsedUsername.success) {
    throw new Error(`Invalid username "${opts.username}": ${parsedUsername.error.issues[0]?.message ?? 'invalid format'}`);
  }
  if (!opts.email.includes('@')) throw new Error(`Invalid email "${opts.email}".`);
  if (opts.password.length < LIMITS.PASSWORD_MIN || opts.password.length > LIMITS.PASSWORD_MAX) {
    throw new Error(`Password must be between ${LIMITS.PASSWORD_MIN} and ${LIMITS.PASSWORD_MAX} characters.`);
  }
}

export async function seedAdmin(overrides: Partial<SeedAdminOptions> = {}, args: string[] = []): Promise<SeedAdminResult> {
  const opts = resolveOptions(overrides, args);
  validateOptions(opts);
  const passwordHash = await PasswordHasher.hash(opts.password);
  const nowIso = new Date().toISOString();

  await MongoDatabase.connect();
  const result = await PostgresPool.withTransaction<SeedAdminResult>(async (client) => {
    const existing = await client.query<{ id: string; username: string; email: string }>(
      `SELECT id, username, email FROM members WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2) LIMIT 1`,
      [opts.username, opts.email]
    );
    if (existing.rows.length > 0) {
      const row = existing.rows[0];
      await client.query(
        `UPDATE members SET username = $1, role = 'admin', status = 'active', password = $2, terms_accepted = true,
         terms_accepted_at = COALESCE(terms_accepted_at, NOW()), updated_at = NOW() WHERE id = $3`,
        [opts.username, passwordHash, row.id]
      );
      return { id: row.id, username: opts.username, email: row.email, role: 'admin', action: 'updated' };
    }
    const id = uuidv7();
    await PostgresUserRepository.create(
      { id, username: opts.username, email: opts.email, passwordHash, role: 'admin', status: 'active', acceptedTerms: true },
      client
    );
    return { id, username: opts.username, email: opts.email, role: 'admin', action: 'created' };
  }, 'SERIALIZABLE');

  await MongoMemberRepository.createOrUpdate({
    id: result.id,
    username: result.username,
    name: opts.name,
    role: 'admin',
    status: 'active',
    terms_accepted: true,
    terms_accepted_at: nowIso,
  });
  return result;
}

const isDirectRun = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isDirectRun) {
  seedAdmin({}, process.argv.slice(2))
    .then((res) => console.log(`✅ Admin ${res.action}:`, { id: res.id, username: res.username, email: res.email, role: res.role }))
    .catch((err: unknown) => {
      console.error('❌ Error seeding admin:', err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await PostgresPool.close().catch(() => {});
      await MongoDatabase.close().catch(() => {});
    });
}
