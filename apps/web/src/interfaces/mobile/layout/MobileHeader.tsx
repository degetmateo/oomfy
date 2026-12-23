import React from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { isMainMobileRoute } from '../../../config/navigation.js';
import { MobileDrawerTrigger } from '../../../components/layout/MobileDrawerTrigger.js';
import { useViewActivity } from '../../../contexts/ViewActivityContext.js';
import { useStableNavigate } from '../../../hooks/useStableNavigate.js';
import type { SurfaceHeaderProps } from '../../desktop/layout/DesktopHeader.js';

const MobileHeaderChrome: React.FC<SurfaceHeaderProps & { effectivePathname: string }> = ({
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
  const shouldShowDrawerTrigger = showBack !== true && isMainRoute;

  const handleScrollTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-20 bg-dark-bg border-b border-dark-border px-4 pb-3 safe-top-header flex items-center gap-2.5 select-none">
      {shouldShowDrawerTrigger && <MobileDrawerTrigger />}
      {shouldShowBack && (
        <button
          ref={backButtonRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onBack) onBack();
            else navigate(-1);
          }}
          className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center text-dark-muted hover:text-brand-400 active:bg-dark-border/40 transition-colors rounded select-none flex-shrink-0 touch-manipulation"
          title={backLabel || 'Volver'}
          aria-label={backLabel || 'Volver atrás'}
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
      <div onClick={handleScrollTop} className="cursor-pointer group flex-1 min-w-0" title="Volver arriba">
        <h1 className="oomfy-page-title text-lg font-bold tracking-tight text-white truncate">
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

const NonPersistentMobileHeader: React.FC<SurfaceHeaderProps> = (props) => {
  const location = useLocation();
  return <MobileHeaderChrome {...props} effectivePathname={location.pathname} />;
};

const MobileHeaderBase: React.FC<SurfaceHeaderProps> = (props) => {
  const { viewKey, isPersistent } = useViewActivity();
  if (isPersistent && viewKey) {
    return <MobileHeaderChrome {...props} effectivePathname={viewKey} />;
  }
  return <NonPersistentMobileHeader {...props} />;
};

export const MobileHeader = React.memo(MobileHeaderBase);
