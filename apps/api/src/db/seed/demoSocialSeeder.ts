import { v7 as uuidv7 } from 'uuid';
import { PasswordHasher } from '../../infrastructure/adapters/PasswordHasher.js';
import { PostgresPool } from '../../infrastructure/database/postgres/PostgresPool.js';
import { MongoMemberRepository } from '../../infrastructure/repositories/mongo/MongoMemberRepository.js';
import { PostgresUserRepository } from '../../infrastructure/repositories/postgres/PostgresUserRepository.js';
import { FollowService } from '../../services/follows/FollowService.js';
import { TopicOnboardingService } from '../../services/topics/TopicOnboardingService.js';
import { DEMO_EMAIL_DOMAIN, DEMO_PASSWORD, DEMO_USERS, SeededUser } from './demoUsersData.js';

const ADMIN_TOPICS = ['desarrollo-web', 'pixel-art', 'gaming', 'retro'];
const ADMIN_FOLLOWS = ['luna_dev', 'pixel_kuro', 'sofia_art', 'nico_gamer', 'tomas_astro', 'mateo_beats'];
const FOLLOW_ADMIN = [
  'luna_dev', 'pixel_kuro', 'mateo_beats', 'sofia_art', 'nico_gamer',
  'valen_cine', 'tomas_astro', 'camila_photo', 'diego_retro', 'leo_newbie',
];

async function upsertDemoUser(seed: (typeof DEMO_USERS)[number], passwordHash: string): Promise<SeededUser> {
  const email = `${seed.username}@${DEMO_EMAIL_DOMAIN}`;
  const createdAtDate = new Date(Date.now() - seed.ageDays * 86_400_000);
  const createdAtIso = createdAtDate.toISOString();

  const id = await PostgresPool.withTransaction<string>(async (client) => {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM members WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2) LIMIT 1`,
      [seed.username, email]
    );
    if (existing.rows.length > 0) {
      const uid = existing.rows[0].id;
      await client.query(
        `UPDATE members SET username = $1, email = $2, password = $3, role = $4, status = 'active',
         terms_accepted = true, terms_accepted_at = COALESCE(terms_accepted_at, $5),
         created_at = $5, updated_at = NOW() WHERE id = $6`,
        [seed.username, email, passwordHash, seed.role, createdAtIso, uid]
      );
      return uid;
    }
    const newId = uuidv7();
    await PostgresUserRepository.create(
      { id: newId, username: seed.username, email, passwordHash, role: seed.role, status: 'active', acceptedTerms: true },
      client
    );
    await client.query(`UPDATE members SET created_at = $1, terms_accepted_at = $1 WHERE id = $2`, [createdAtIso, newId]);
    return newId;
  }, 'SERIALIZABLE');

  await MongoMemberRepository.createOrUpdate({
    id,
    username: seed.username,
    name: seed.name,
    role: seed.role,
    status: 'active',
    bio: seed.bio,
    pronouns: seed.pronouns,
    location: seed.location,
    badges: seed.badges ?? [],
    chat_privacy: seed.chat_privacy ?? 'everyone',
    terms_accepted: true,
    terms_accepted_at: createdAtIso,
    created_at: createdAtIso,
  });

  return { id, username: seed.username, name: seed.name, email, role: seed.role, topics: seed.topics };
}

export async function seedDemoUsersAndGraph(admin: SeededUser) {
  const passwordHash = await PasswordHasher.hash(DEMO_PASSWORD);
  const usersByUsername = new Map<string, SeededUser>([[admin.username, admin]]);
  const demoUsers: SeededUser[] = [];

  for (const seed of DEMO_USERS) {
    const user = await upsertDemoUser(seed, passwordHash);
    usersByUsername.set(user.username, user);
    demoUsers.push(user);
  }

  await TopicOnboardingService.updateInterests(admin.id, { topic_slugs: ADMIN_TOPICS });
  for (const user of demoUsers) {
    await TopicOnboardingService.updateInterests(user.id, { topic_slugs: user.topics });
  }

  let followsCreated = 0;
  const safeFollow = async (follower: SeededUser, targetUsername: string) => {
    if (follower.username === targetUsername || !usersByUsername.has(targetUsername)) return;
    await FollowService.follow(follower, targetUsername);
    followsCreated++;
  };

  for (const target of ADMIN_FOLLOWS) await safeFollow(admin, target);
  for (const followerName of FOLLOW_ADMIN) {
    const follower = usersByUsername.get(followerName);
    if (follower) await safeFollow(follower, admin.username);
  }

  for (let i = 0; i < demoUsers.length; i++) {
    const u = demoUsers[i];
    const shared = demoUsers.filter((other) => other.id !== u.id && other.topics.some((t) => u.topics.includes(t)));
    for (const target of shared.slice(0, 3)) {
      await safeFollow(u, target.username);
    }
    const ringTarget = demoUsers[(i + 1) % demoUsers.length];
    if (ringTarget && !shared.slice(0, 3).some((s) => s.id === ringTarget.id)) {
      await safeFollow(u, ringTarget.username);
    }
  }

  return { usersByUsername, allUsers: [admin, ...demoUsers], followsCreated };
}
