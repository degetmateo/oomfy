import React from 'react';
import { BadgeId } from '@oomfy/shared';

export const BadgeGlyph: React.FC<{ id: BadgeId; className?: string }> = ({ id, className = 'w-3.5 h-3.5' }) => {
  const svgClass = `block shrink-0 ${className}`.trim();

  switch (id) {
    case 'admin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={svgClass} aria-hidden="true" focusable="false">
          <path d="M4 16L3 7L8 11.5L12 4L16 11.5L21 7L20 16H4ZM4 17.5H20V20H4V17.5Z" />
        </svg>
      );
    case 'mod':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={svgClass} aria-hidden="true" focusable="false">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 3L19.5 6V11.5C19.5 16.5 16.5 19.6 12 21C7.5 19.6 4.5 16.5 4.5 11.5V6L12 3ZM12 6L7.3 7.9V11.5C7.3 14.9 9.3 17 12 18C14.7 17 16.7 14.9 16.7 11.5V7.9L12 6Z"
          />
        </svg>
      );
    case 'beta_tester':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={svgClass} aria-hidden="true" focusable="false">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M7.5 3H16.5V5.2H15V9.8L19.4 18.8Q20.5 21 18.1 21H5.9Q3.5 21 4.6 18.8L9 9.8V5.2H7.5V3ZM11 5.2V10.2L8.5 15.2H15.5L13 10.2V5.2H11Z"
          />
        </svg>
      );
    case 'early_adopter':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={svgClass} aria-hidden="true" focusable="false">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 3L20 12L12 21L4 12L12 3ZM12 7L7.6 12L12 17L16.4 12L12 7Z"
          />
        </svg>
      );
  }
};
