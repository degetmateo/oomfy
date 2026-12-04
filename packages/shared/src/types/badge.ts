export type RoleBadgeId = 'admin' | 'mod' | 'member';
export type GrantableBadgeId = 'beta_tester' | 'early_adopter';
export type BadgeId = RoleBadgeId | GrantableBadgeId;

export interface BadgeDefinition {
  id: BadgeId;
  label: string;
  description: string;
  kind: 'role' | 'grantable';
  capabilities: readonly string[];
}

export const GRANTABLE_BADGE_IDS: readonly GrantableBadgeId[] = ['beta_tester', 'early_adopter'] as const;

export const BADGE_CATALOG: Record<BadgeId, BadgeDefinition> = {
  admin: {
    id: 'admin',
    label: 'Administrador',
    description: 'Administrador oficial de Oomfy',
    kind: 'role',
    capabilities: ['admin_panel', 'moderation'],
  },
  mod: {
    id: 'mod',
    label: 'Moderador',
    description: 'Moderador de la comunidad Oomfy',
    kind: 'role',
    capabilities: ['moderation'],
  },
  member: {
    id: 'member',
    label: 'Miembro',
    description: 'Miembro de la comunidad Oomfy',
    kind: 'role',
    capabilities: [],
  },
  beta_tester: {
    id: 'beta_tester',
    label: 'BETA TESTER',
    description: 'Probador oficial de nuevas funciones en Oomfy',
    kind: 'grantable',
    capabilities: ['beta_features'],
  },
  early_adopter: {
    id: 'early_adopter',
    label: 'DE LOS PRIMEROS',
    description: 'Uno de los primeros miembros en unirse a Oomfy',
    kind: 'grantable',
    capabilities: [],
  },
};

export function isGrantableBadgeId(value: unknown): value is GrantableBadgeId {
  return value === 'beta_tester' || value === 'early_adopter';
}

export function resolveUserBadges(role?: string | null, customBadges?: readonly string[] | null): BadgeDefinition[] {
  const normRole = (role || 'member').toLowerCase();
  const primaryId: RoleBadgeId = normRole === 'admin' ? 'admin' : normRole === 'mod' ? 'mod' : 'member';
  const result: BadgeDefinition[] = [BADGE_CATALOG[primaryId]];
  const seen = new Set<BadgeId>([primaryId]);

  if (normRole === 'tester' && !seen.has('beta_tester')) {
    seen.add('beta_tester');
    result.push(BADGE_CATALOG.beta_tester);
  }

  for (const raw of customBadges || []) {
    if (isGrantableBadgeId(raw) && !seen.has(raw)) {
      seen.add(raw);
      result.push(BADGE_CATALOG[raw]);
    }
  }
  return result;
}
