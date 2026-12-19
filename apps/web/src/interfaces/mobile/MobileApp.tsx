import React from 'react';
import { InterfaceRoutes, InterfaceViewRegistry } from '../core/InterfaceRoutes.js';
import { MobileLayout } from './layout/MobileLayout.js';
import { MobileHomeView } from './views/MobileHomeView.js';
import { MobileExploreView } from './views/MobileExploreView.js';
import { MobileNotificationsView } from './views/MobileNotificationsView.js';
import { MobileChatsView } from './views/MobileChatsView.js';
import { MobileRadioView } from './views/MobileRadioView.js';
import { MobileBookmarksView } from './views/MobileBookmarksView.js';
import { MobileSettingsView } from './views/MobileSettingsView.js';
import { MobileProfileView } from './views/MobileProfileView.js';
import { MobilePublicationDetailView } from './views/MobilePublicationDetailView.js';

const MOBILE_VIEWS: InterfaceViewRegistry = {
  Layout: MobileLayout,
  HomeView: MobileHomeView,
  ExploreView: MobileExploreView,
  NotificationsView: MobileNotificationsView,
  ChatsView: MobileChatsView,
  RadioView: MobileRadioView,
  BookmarksView: MobileBookmarksView,
  SettingsView: MobileSettingsView,
  ProfileView: MobileProfileView,
  PublicationDetailView: MobilePublicationDetailView,
};

export const MobileApp: React.FC = () => <InterfaceRoutes views={MOBILE_VIEWS} />;

export default MobileApp;
