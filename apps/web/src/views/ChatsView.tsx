import React from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery.js';
import { DesktopChatsView } from '../components/chat/desktop/DesktopChatsView.js';
import { MobileChatsView } from '../components/chat/mobile/MobileChatsView.js';

export const ChatsView: React.FC = () => {
  const isMobile = useMediaQuery('(max-width: 767px)', false);
  return isMobile ? <MobileChatsView /> : <DesktopChatsView />;
};
