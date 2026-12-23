import React from 'react';
import { useLocation } from 'react-router-dom';
import { Navbar } from '../../../components/layout/Navbar.js';
import { Aside } from '../../../components/layout/Aside.js';
import { PersistentViewHost } from '../../../components/layout/PersistentViewHost.js';
import { PushReconnectBanner } from '../../../components/notifications/PushReconnectBanner.js';
import { DesktopGuestBanner } from './DesktopGuestBanner.js';

export const DesktopLayout: React.FC = () => {
  const location = useLocation();
  const isChatsRoute = location.pathname.startsWith('/chats');

  return (
    <div
      data-interface="desktop"
      className={`bg-dark-bg text-dark-text flex flex-row justify-center ${
        isChatsRoute
          ? 'max-w-[1440px] w-full app-chats-shell overflow-hidden'
          : 'max-w-7xl min-h-screen'
      } mx-auto font-mono`}
    >
      <Navbar />

      <main
        data-oomfy-nudge-target="true"
        className={`relative flex-1 min-w-0 ${
          isChatsRoute ? 'max-w-none h-full min-h-0 flex flex-col overflow-hidden' : 'max-w-2xl min-h-screen pb-24'
        } border-r border-dark-border`}
      >
        <PushReconnectBanner />
        <PersistentViewHost isChatsRoute={isChatsRoute} />
      </main>

      {!isChatsRoute && <Aside />}
      <DesktopGuestBanner />
    </div>
  );
};
