import React from 'react';
import { InterfaceRoutes, InterfaceViewRegistry } from '../core/InterfaceRoutes.js';
import { DesktopLayout } from './layout/DesktopLayout.js';
import { DesktopHomeView } from './views/DesktopHomeView.js';
import { DesktopExploreView } from './views/DesktopExploreView.js';
import { DesktopNotificationsView } from './views/DesktopNotificationsView.js';
import { DesktopChatsView } from './views/DesktopChatsView.js';
import { DesktopRadioView } from './views/DesktopRadioView.js';
import { DesktopBookmarksView } from './views/DesktopBookmarksView.js';
import { DesktopSettingsView } from './views/DesktopSettingsView.js';
import { DesktopProfileView } from './views/DesktopProfileView.js';
import { DesktopPublicationDetailView } from './views/DesktopPublicationDetailView.js';

const DESKTOP_VIEWS: InterfaceViewRegistry = {
  Layout: DesktopLayout,
  HomeView: DesktopHomeView,
  ExploreView: DesktopExploreView,
  NotificationsView: DesktopNotificationsView,
  ChatsView: DesktopChatsView,
  RadioView: DesktopRadioView,
  BookmarksView: DesktopBookmarksView,
  SettingsView: DesktopSettingsView,
  ProfileView: DesktopProfileView,
  PublicationDetailView: DesktopPublicationDetailView,
};

export const DesktopApp: React.FC = () => <InterfaceRoutes views={DESKTOP_VIEWS} />;

export default DesktopApp;
