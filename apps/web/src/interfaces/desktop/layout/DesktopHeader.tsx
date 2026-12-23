import React from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { isMainMobileRoute } from '../../../config/navigation.js';
import { useViewActivity } from '../../../contexts/ViewActivityContext.js';
import { useStableNavigate } from '../../../hooks/useStableNavigate.js';

export interface SurfaceHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  backLabel?: string;
  backButtonRef?: React.RefObject<HTMLButtonElement>;
  children?: React.ReactNode;
}

const DesktopHeaderChrome: React.FC<SurfaceHeaderProps & { effectivePathname: string }> = ({
  title,
  subtitle,
  showBack,
  onBack,
  backLabel,
  backButtonRef,
  effectivePathname,
  children,
}) => {
  const navigate = useStableNavigate();
  const isMainRoute = isMainMobileRoute(effectivePathname);
  const shouldShowBack = showBack !== undefined ? showBack : !isMainRoute;

  const handleScrollTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-20 bg-dark-bg border-b border-dark-border px-6 py-3.5 flex items-center gap-3 select-none">
      {shouldShowBack && (
        <button
          ref={backButtonRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onBack) onBack();
            else navigate(-1);
          }}
          className="min-w-[28px] min-h-[28px] p-1.5 -ml-1 text-dark-muted hover:text-brand-400 hover:bg-dark-border/40 transition-colors rounded select-none flex-shrink-0 flex items-center justify-center"
          title={backLabel || 'Volver'}
          aria-label={backLabel || 'Volver atrás'}
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
      <div onClick={handleScrollTop} className="cursor-pointer group flex-1 min-w-0" title="Volver arriba">
        <h1 className="oomfy-page-title text-xl font-bold tracking-tight text-white group-hover:text-brand-400 transition-colors truncate">
          {title}
        </h1>
        {subtitle && <p className="text-xs text-dark-muted truncate">{subtitle}</p>}
      </div>

      {children && (
        <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2">
          {children}
        </div>
      )}
    </header>
  );
};

const NonPersistentDesktopHeader: React.FC<SurfaceHeaderProps> = (props) => {
  const location = useLocation();
  return <DesktopHeaderChrome {...props} effectivePathname={location.pathname} />;
};

const DesktopHeaderBase: React.FC<SurfaceHeaderProps> = (props) => {
  const { viewKey, isPersistent } = useViewActivity();
  if (isPersistent && viewKey) {
    return <DesktopHeaderChrome {...props} effectivePathname={viewKey} />;
  }
  return <NonPersistentDesktopHeader {...props} />;
};

export const DesktopHeader = React.memo(DesktopHeaderBase);
