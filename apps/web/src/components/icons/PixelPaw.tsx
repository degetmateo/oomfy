import React from 'react';
import { PawPrint } from 'lucide-react';

interface Props {
  active?: boolean;
  className?: string;
  size?: number;
}

export const PixelPaw: React.FC<Props> = ({ active = false, className = '', size = 18 }) => {
  return (
    <PawPrint
      width={size}
      height={size}
      size={size}
      strokeWidth={2}
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.22 : 0}
      aria-hidden="true"
      data-icon="paw"
      className={`inline-block flex-shrink-0 ${active ? 'text-brand-400' : ''} ${className}`}
    />
  );
};
