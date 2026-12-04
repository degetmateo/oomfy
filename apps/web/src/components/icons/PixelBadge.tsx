import React from 'react';
import { UserBadges } from './UserBadges.js';

interface Props {
  role?: string;
  badges?: string[] | null;
  variant?: 'inline' | 'profile';
}

export const PixelBadge: React.FC<Props> = ({ role, badges, variant = 'inline' }) => {
  return <UserBadges role={role} badges={badges} variant={variant} />;
};
