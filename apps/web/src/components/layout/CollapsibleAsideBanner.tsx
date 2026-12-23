import React, { useId } from 'react';
import { ChevronUp } from 'lucide-react';
import { useCollapsibleBanner } from '../../hooks/useCollapsibleBanner.js';

interface CollapsibleAsideBannerProps {
  storageKey: string;
  title: string;
  icon?: React.ReactNode;
  headerMeta?: React.ReactNode;
  headerAction?: React.ReactNode;
  ariaLabel?: string;
  sectionProps?: React.HTMLAttributes<HTMLElement>;
  isOpen?: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
}

export const CollapsibleAsideBanner: React.FC<CollapsibleAsideBannerProps> = ({
  storageKey,
  title,
  icon,
  headerMeta,
  headerAction,
  ariaLabel,
  sectionProps,
  isOpen: controlledIsOpen,
  onToggle: controlledOnToggle,
  children,
}) => {
  const headingId = useId();
  const contentId = useId();
  const internalState = useCollapsibleBanner(storageKey);
  const isOpen = controlledIsOpen ?? internalState.isOpen;
  const handleToggle = controlledOnToggle ?? internalState.toggle;

  return (
    <section
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : headingId}
      {...sectionProps}
      className={`flex flex-col border border-dark-border bg-dark-card/40 ${sectionProps?.className ?? ''}`.trim()}
    >
      <div
        className={`relative flex items-center justify-between gap-2 px-3 py-2 bg-dark-card/60 hover:bg-dark-card transition-colors select-none ${
          isOpen ? 'border-b border-dark-border' : ''
        }`}
      >
        <h3 id={headingId} className="flex-1 min-w-0 m-0 flex items-center">
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={contentId}
            onClick={handleToggle}
            className="w-full flex items-center gap-2 min-w-0 text-left cursor-pointer after:content-[''] after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-brand-500 focus-visible:after:-outline-offset-2"
          >
            {icon}
            <span className="text-[11px] font-bold uppercase tracking-wider text-white truncate">
              {title}
            </span>
          </button>
        </h3>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {headerMeta}
          {headerAction && (
            <div className="relative z-10 flex items-center">
              {headerAction}
            </div>
          )}
          <ChevronUp
            aria-hidden="true"
            data-banner-chevron={isOpen ? 'up' : 'down'}
            className={`w-3.5 h-3.5 text-dark-muted pointer-events-none motion-safe:transition-transform motion-safe:duration-200 ${
              isOpen ? 'rotate-0' : 'rotate-180'
            }`}
          />
        </div>
      </div>

      <div id={contentId} hidden={!isOpen} className="aside-banner-body">
        {children}
      </div>
    </section>
  );
};
