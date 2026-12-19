import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { isMainMobileRoute } from '../../config/navigation.js';
import { MobileDrawerTrigger } from './MobileDrawerTrigger.js';
import { useViewActivity } from '../../contexts/ViewActivityContext.js';
import { useStableNavigate } from '../../hooks/useStableNavigate.js';
import { useInterfaceMode } from '../../interfaces/core/InterfaceModeContext.js';
import { DesktopHeader, SurfaceHeaderProps } from '../../interfaces/desktop/layout/DesktopHeader.js';
import { MobileHeader } from '../../interfaces/mobile/layout/MobileHeader.js';

export type HeaderProps = SurfaceHeaderProps;

const StandaloneHeaderChrome: React.FC<HeaderProps & { effectivePathname: string }> = ({
  title,
  subtitle,
  showBack,
  onBack,
  backLabel,
  backButtonRef,
  onRefresh,
  isRefreshing: externalIsRefreshing,
  hideRefreshOnMobile = false,
  effectivePathname,
  children,
}) => {
  const navigate = useStableNavigate();
  const [internalRefreshing, setInternalRefreshing] = useState(false);
  const isMainRoute = isMainMobileRoute(effectivePathname);
  const shouldShowBack = showBack !== undefined ? showBack : !isMainRoute;
  const shouldShowDrawerTrigger = showBack !== true && isMainRoute;
  const isRefreshing = externalIsRefreshing ?? internalRefreshing;

  const handleScrollTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.documentElement.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRefreshClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onRefresh || isRefreshing) return;
    setInternalRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setInternalRefreshing(false);
    }
  };

  return (
    <header className="sticky top-0 z-20 bg-dark-bg border-b border-dark-border px-4 sm:px-6 pb-3.5 safe-top-header flex items-center gap-3 select-none">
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
          className="p-1.5 -ml-1 text-dark-muted hover:text-brand-400 hover:bg-dark-border/40 transition-colors rounded select-none flex-shrink-0"
          title={backLabel || 'Volver'}
          aria-label={backLabel || 'Volver atrás'}
        >
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
      <div onClick={handleScrollTop} className="cursor-pointer group flex-1 min-w-0" title="Volver arriba">
        <h1 className="oomfy-page-title text-lg sm:text-xl font-bold tracking-tight text-white group-hover:text-brand-400 transition-colors truncate">
          {title}
        </h1>
        {subtitle && <p className="text-xs text-dark-muted truncate">{subtitle}</p>}
      </div>

      {onRefresh && (
        <button
          type="button"
          onClick={handleRefreshClick}
          disabled={isRefreshing}
          title="Actualizar contenido"
          aria-label="Actualizar contenido"
          className={`${hideRefreshOnMobile ? 'hidden md:flex' : 'flex'} min-w-[28px] min-h-[28px] justify-center p-1.5 border border-dark-border hover:border-brand-500 text-dark-muted hover:text-brand-400 pixel-button transition-colors items-center gap-1.5 text-xs`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-brand-400' : ''}`} />
          <span className="hidden sm:inline text-[11px] font-mono">Actualizar</span>
        </button>
      )}

      {children && <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2">{children}</div>}
    </header>
  );
};

const NonPersistentStandaloneHeader: React.FC<HeaderProps> = (props) => {
  const location = useLocation();
  return <StandaloneHeaderChrome {...props} effectivePathname={location.pathname} />;
};

const HeaderBase: React.FC<HeaderProps> = (props) => {
  const { isMobile, hasProvider } = useInterfaceMode();
  const { viewKey, isPersistent } = useViewActivity();

  if (hasProvider) {
    return isMobile ? <MobileHeader {...props} /> : <DesktopHeader {...props} />;
  }
  if (isPersistent && viewKey) {
    return <StandaloneHeaderChrome {...props} effectivePathname={viewKey} />;
  }
  return <NonPersistentStandaloneHeader {...props} />;
};

export const Header = React.memo(HeaderBase);
