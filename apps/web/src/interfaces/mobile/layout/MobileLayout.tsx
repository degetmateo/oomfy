import React from 'react';
import { useLocation } from 'react-router-dom';
import { MobileBottomNav } from '../../../components/layout/MobileBottomNav.js';
import { MobileSideDrawer } from '../../../components/layout/MobileSideDrawer.js';
import { MobileFloatingButton } from '../../../components/layout/MobileFloatingButton.js';
import { PersistentViewHost } from '../../../components/layout/PersistentViewHost.js';
import { PushReconnectBanner } from '../../../components/notifications/PushReconnectBanner.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useVirtualKeyboard } from '../../../hooks/useVirtualKeyboard.js';
import { MobileGuestBanner } from './MobileGuestBanner.js';

export const MobileLayout: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const location = useLocation();
  const isChatsRoute = location.pathname.startsWith('/chats');
  useVirtualKeyboard();

  return (
    <div
      data-interface="mobile"
      className={`bg-dark-bg text-dark-text flex flex-col justify-center w-full ${
        isChatsRoute ? 'app-chats-shell overflow-hidden' : 'min-h-screen'
      } mx-auto font-mono`}
    >
      <main
        data-oomfy-nudge-target="true"
        className={`relative flex-1 min-w-0 ${
          isChatsRoute ? 'h-full min-h-0 flex flex-col overflow-hidden' : 'min-h-screen pb-40'
        }`}
      >
        <PushReconnectBanner />
        <PersistentViewHost isChatsRoute={isChatsRoute} />
      </main>

      <MobileBottomNav />
      <MobileSideDrawer />
      {isAuthenticated && <MobileFloatingButton />}
      <MobileGuestBanner />
    </div>
  );
};
