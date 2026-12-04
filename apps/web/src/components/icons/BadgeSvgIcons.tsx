import React from 'react';
import { BadgeId } from '@oomfy/shared';

export const BadgeGlyph: React.FC<{ id: BadgeId; className?: string }> = ({ id, className = 'w-3.5 h-3.5' }) => {
  switch (id) {
    case 'admin':
      return (
        <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
          <path d="M2 12h12v2H2v-2zm0-1L1 4l4 3 3-4 3 4 4-3-1 7H2z" />
        </svg>
      );
    case 'mod':
      return (
        <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
          <path d="M8 1L2 3.5v4.3c0 3.7 2.5 6.8 6 7.7 3.5-.9 6-4 6-7.7V3.5L8 1zm0 2.2l4 1.6v3c0 2.5-1.6 4.7-4 5.5V3.2z" />
        </svg>
      );
    case 'beta_tester':
      return (
        <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
          <path d="M6 2h4v2H9v3.2l3.8 5.3A1 1 0 0 1 12 14H4a1 1 0 0 1-.8-1.5L7 7.2V4H6V2zm1.5 6.8L5.3 12h5.4L8.5 8.8h-1z" />
        </svg>
      );
    case 'early_adopter':
      return (
        <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
          <path d="M8 1l5.5 4.5L8 15 2.5 5.5 8 1zm0 2.6L5.1 6l2.9 5.5L10.9 6 8 3.6z" />
        </svg>
      );
    case 'member':
    default:
      return (
        <svg viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
          <path d="M8 1.5l1.9 1.3 2.3-.2.8 2.2 2 1.2-.5 2.3.5 2.3-2 1.2-.8 2.2-2.3-.2L8 14.5l-1.9-1.3-2.3.2-.8-2.2-2-1.2.5-2.3-.5-2.3 2-1.2.8-2.2 2.3.2L8 1.5zm-.8 8.3l4-4-1.1-1.1-2.9 2.9-1.3-1.3-1.1 1.1 2.4 2.4z" />
        </svg>
      );
  }
};
