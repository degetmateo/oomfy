export type RoleBadgeId = 'admin' | 'mod';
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
  const normRole = (role || '').toLowerCase();
  const result: BadgeDefinition[] = [];
  const seen = new Set<BadgeId>();

  if (normRole === 'admin') {
    seen.add('admin');
    result.push(BADGE_CATALOG.admin);
  } else if (normRole === 'mod') {
    seen.add('mod');
    result.push(BADGE_CATALOG.mod);
  } else if (normRole === 'tester') {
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
