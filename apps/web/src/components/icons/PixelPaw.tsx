import React from 'react';

interface Props {
  active?: boolean;
  className?: string;
  size?: number;
}

export const PixelPaw: React.FC<Props> = ({ active = false, className = '', size = 18 }) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.25 : 0}
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="paw"
      className={`inline-block flex-shrink-0 ${active ? 'text-brand-400' : ''} ${className}`}
    >
      <ellipse cx="4.1" cy="11" rx="1.6" ry="2.2" transform="rotate(-24 4.1 11)" />
      <ellipse cx="8.9" cy="6.2" rx="1.65" ry="2.3" transform="rotate(-8 8.9 6.2)" />
      <ellipse cx="15.1" cy="6.2" rx="1.65" ry="2.3" transform="rotate(8 15.1 6.2)" />
      <ellipse cx="19.9" cy="11" rx="1.6" ry="2.2" transform="rotate(24 19.9 11)" />
      <path d="M12 11.5c2.3 0 3.8 2 5.1 4 1.1 1.7.9 4.1-1.1 4.9-1.5.6-2.8-.3-4-.3s-2.5.9-4 .3c-2-.8-2.2-3.2-1.1-4.9 1.3-2 2.8-4 5.1-4Z" />
    </svg>
  );
};
