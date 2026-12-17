import React, { useEffect, useId, useState } from 'react';
import { BadgeDefinition, BadgeId, resolveUserBadges, Role } from '@oomfy/shared';
import { BadgeGlyph } from './BadgeSvgIcons.js';
import { ensureBadgeTooltipListeners, supportsPopoverHint } from './BadgeTooltipHelper.js';

const BADGE_STYLE: Record<BadgeId, string> = {
  admin: 'border-red-500/60 bg-red-500/15 text-red-400 hover:bg-red-500/25',
  mod: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25',
  beta_tester: 'border-sky-500/60 bg-sky-500/15 text-sky-400 hover:bg-sky-500/25',
  early_adopter: 'border-amber-500/60 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25',
};

const BADGE_ICON_COLOR: Record<BadgeId, string> = {
  admin: 'text-red-400',
  mod: 'text-emerald-400',
  beta_tester: 'text-sky-400',
  early_adopter: 'text-amber-400',
};

const BadgeItem: React.FC<{ badge: BadgeDefinition; variant: 'inline' | 'profile' }> = ({ badge, variant }) => {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const tooltipId = `badge-tip-${badge.id}-${reactId}`;
  const anchorName = `--oomfy-badge-${reactId}`;
  const [fallbackOpen, setFallbackOpen] = useState(false);

  useEffect(() => {
    ensureBadgeTooltipListeners();
  }, []);

  const hasNativePopover = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
  const popoverType = supportsPopoverHint() ? 'hint' : 'auto';
  const btnProps: Record<string, any> = {
    type: 'button',
    'aria-label': `${badge.label}: ${badge.description}`,
    'aria-describedby': tooltipId,
    'aria-controls': tooltipId,
    'aria-expanded': hasNativePopover ? undefined : fallbackOpen,
    popovertarget: tooltipId,
    popovertargetaction: 'show',
    interestfor: tooltipId,
    style: { anchorName },
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!hasNativePopover) setFallbackOpen((prev) => !prev);
  };

  return (
    <span className="inline-flex items-center relative">
      <button
        {...btnProps}
        onClick={handleClick}
        className={`oomfy-badge-btn inline-flex items-center justify-center shrink-0 border font-mono leading-none cursor-pointer transition-colors ${variant === 'profile' ? 'h-6 px-2 gap-1.5 text-[10px] font-bold uppercase tracking-wide' : 'w-5 h-5 p-0'
          } ${BADGE_STYLE[badge.id]}`}
      >
        <BadgeGlyph id={badge.id} className="w-3.5 h-3.5" />
        {variant === 'profile' && <span className="oomfy-badge-label">{badge.label}</span>}
      </button>
      <div
        id={tooltipId}
        role="tooltip"
        popover={popoverType as any}
        data-open={fallbackOpen ? 'true' : 'false'}
        style={{ positionAnchor: anchorName } as React.CSSProperties}
        className="oomfy-badge-tooltip text-left font-mono"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-white">
          <BadgeGlyph id={badge.id} className={`w-3.5 h-3.5 ${BADGE_ICON_COLOR[badge.id]}`} />
          <span className="oomfy-badge-label">{badge.label}</span>
        </div>
        <p className="text-[10px] text-dark-muted mt-1 leading-snug">{badge.description}</p>
      </div>
    </span>
  );
};

interface UserBadgesProps {
  role?: Role | string;
  badges?: string[] | null;
  variant?: 'inline' | 'profile';
}

export const UserBadges: React.FC<UserBadgesProps> = ({ role, badges, variant = 'inline' }) => {
  const resolved = resolveUserBadges(role, badges);
  if (resolved.length === 0) return null;

  return (
    <span
      className="inline-flex items-center gap-1 flex-wrap"
      data-testid="user-badges"
      aria-label="Insignias de usuario"
    >
      {resolved.map((badge) => (
        <BadgeItem key={badge.id} badge={badge} variant={variant} />
      ))}
    </span>
  );
};
