import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PixelNavIcon } from '../icons/PixelNavIcon.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useUIStore } from '../../stores/uiStore.js';
import { buildMobileBottomNavItems } from '../../config/navigation.js';
import { useNavBadges } from '../../hooks/useNavBadges.js';
import { RoutePrefetchService } from '../../services/RoutePrefetchService.js';
import { isEditableElement } from '../../hooks/virtualKeyboardHelpers.js';
import {
  isMobileNavVisuallyLifted,
  isStandalonePwa,
  isUserTouchScrolling,
  isViewportNudgeActive,
} from '../../utils/iosStandaloneViewport.js';
import { scheduleMobileBottomNavRecovery, snapMobileBottomNav } from '../../utils/mobileViewportReset.js';

const MobileBottomNavBase: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isMobileChatRoomOpen = useUIStore((s) => s.isMobileChatRoomOpen);
  const location = useLocation();
  const queryClient = useQueryClient();
  const badges = useNavBadges();
  const navRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!isAuthenticated || !user || isMobileChatRoomOpen || typeof window === 'undefined') return;
    snapMobileBottomNav(navRef.current, location.pathname.startsWith('/chats'));
  }, [isAuthenticated, user, isMobileChatRoomOpen, location.pathname]);

  useEffect(() => {
    if (!isAuthenticated || !user || isMobileChatRoomOpen || typeof window === 'undefined') return;
    const isChats = location.pathname.startsWith('/chats');
    const standalone = isStandalonePwa();
    const cancelRecovery = scheduleMobileBottomNavRecovery({
      navEl: navRef.current,
      resetScrollTop: isChats,
      forceStandaloneReflow: standalone,
    });
    const vv = window.visualViewport;
    const onViewportChange = () => {
      if (isViewportNudgeActive() || isUserTouchScrolling() || isEditableElement(document.activeElement)) return;
      if (vv && vv.height < window.innerHeight - 60) return;
      const lifted = Boolean(navRef.current && isMobileNavVisuallyLifted(navRef.current));
      const hasOffset = (window.scrollY || 0) > 0 || Boolean(vv && vv.offsetTop > 0);
      if (!lifted && !hasOffset) return;
      snapMobileBottomNav(navRef.current, isChats, {
        forceStandaloneReflow: lifted || (standalone && Boolean(vv && vv.offsetTop > 0)),
      });
    };
    vv?.addEventListener('resize', onViewportChange);
    vv?.addEventListener('scroll', onViewportChange);
    window.addEventListener('pageshow', onViewportChange);
    return () => {
      cancelRecovery();
      vv?.removeEventListener('resize', onViewportChange);
      vv?.removeEventListener('scroll', onViewportChange);
      window.removeEventListener('pageshow', onViewportChange);
    };
  }, [isAuthenticated, user, isMobileChatRoomOpen, location.pathname]);

  if (!isAuthenticated || !user || isMobileChatRoomOpen) return null;

  const links = buildMobileBottomNavItems(badges);

  return (
    <nav ref={navRef} aria-label="Navegación móvil" className="md:hidden mobile-keyboard-hide mobile-bottom-nav fixed bottom-0 left-0 right-0 z-40 bg-dark-bg border-t border-dark-border flex justify-around items-center gap-1 font-mono select-none touch-manipulation">
      {links.map(({ to, label, icon, badge, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          aria-label={badge && badge > 0 ? `${label} (${badge > 9 ? '9+' : badge})` : label}
          onPointerDown={() => RoutePrefetchService.prefetchRouteData(queryClient, to)}
          onClick={() => { if (location.pathname === to) window.scrollTo?.({ top: 0, behavior: 'smooth' }); }}
          className={({ isActive }) =>
            `flex-1 min-h-[52px] py-2 flex items-center justify-center relative rounded-lg touch-manipulation active:scale-95 active:opacity-80 transition-[color,background-color,transform,opacity] duration-75 ${
              isActive ? 'text-brand-400 bg-brand-400/10' : 'text-dark-muted hover:text-dark-text'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <div className="relative">
                <PixelNavIcon name={icon} active={isActive} size={26} />
                {Boolean(badge && badge > 0) && (
                  <span className="absolute -top-1.5 -right-2.5 px-1.5 min-w-[18px] h-[18px] flex items-center justify-center text-[10px] font-bold bg-brand-500 text-black border border-brand-400">
                    {(badge ?? 0) > 9 ? '9+' : badge}
                  </span>
                )}
              </div>
              {isActive && <span className="absolute bottom-0.5 w-6 h-0.5 bg-brand-500 rounded-full" />}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
};

export const MobileBottomNav = React.memo(MobileBottomNavBase);
