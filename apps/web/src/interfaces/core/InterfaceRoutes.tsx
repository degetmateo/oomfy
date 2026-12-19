import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '../../components/auth/ProtectedRoute.js';

const DefaultTopicHubView = lazy(() =>
  import('../../views/TopicHubView.js').then((m) => ({ default: m.TopicHubView }))
);
const DefaultInvitesView = lazy(() =>
  import('../../views/InvitesView.js').then((m) => ({ default: m.InvitesView }))
);
const DefaultAdminView = lazy(() =>
  import('../../views/AdminView.js').then((m) => ({ default: m.AdminView }))
);
const DefaultModerationView = lazy(() =>
  import('../../views/ModerationView.js').then((m) => ({ default: m.ModerationView }))
);
const DefaultFollowListView = lazy(() =>
  import('../../views/FollowListView.js').then((m) => ({ default: m.FollowListView }))
);
const DefaultPublicationInteractionsView = lazy(() =>
  import('../../views/PublicationInteractionsView.js').then((m) => ({
    default: m.PublicationInteractionsView,
  }))
);
const ExternalWarningView = lazy(() =>
  import('../../views/ExternalWarningView.js').then((m) => ({ default: m.ExternalWarningView }))
);
const SigninView = lazy(() =>
  import('../../views/SigninView.js').then((m) => ({ default: m.SigninView }))
);
const SignupView = lazy(() =>
  import('../../views/SignupView.js').then((m) => ({ default: m.SignupView }))
);
const VerifyView = lazy(() =>
  import('../../views/VerifyView.js').then((m) => ({ default: m.VerifyView }))
);
const ResetPasswordView = lazy(() =>
  import('../../views/ResetPasswordView.js').then((m) => ({ default: m.ResetPasswordView }))
);
const PrivacyPolicyView = lazy(() =>
  import('../../views/PrivacyPolicyView.js').then((m) => ({ default: m.PrivacyPolicyView }))
);
const TermsAndConditionsView = lazy(() =>
  import('../../views/TermsAndConditionsView.js').then((m) => ({ default: m.TermsAndConditionsView }))
);

export interface InterfaceViewRegistry {
  Layout: React.ComponentType;
  HomeView: React.ComponentType;
  ExploreView: React.ComponentType;
  NotificationsView: React.ComponentType;
  ChatsView: React.ComponentType;
  RadioView: React.ComponentType;
  BookmarksView: React.ComponentType;
  SettingsView: React.ComponentType;
  ProfileView: React.ComponentType;
  PublicationDetailView: React.ComponentType;
  TopicHubView?: React.ComponentType;
  InvitesView?: React.ComponentType;
  AdminView?: React.ComponentType;
  ModerationView?: React.ComponentType;
  FollowListView?: React.ComponentType;
  PublicationInteractionsView?: React.ComponentType;
}

const RouteChunkFallback: React.FC = () => (
  <div role="status" className="p-8 text-center text-xs text-dark-muted font-mono">
    Cargando...
  </div>
);

export const InterfaceRoutes: React.FC<{ views: InterfaceViewRegistry }> = ({ views }) => {
  const {
    Layout,
    HomeView,
    ExploreView,
    NotificationsView,
    ChatsView,
    RadioView,
    BookmarksView,
    SettingsView,
    ProfileView,
    PublicationDetailView,
    TopicHubView = DefaultTopicHubView,
    InvitesView = DefaultInvitesView,
    AdminView = DefaultAdminView,
    ModerationView = DefaultModerationView,
    FollowListView = DefaultFollowListView,
    PublicationInteractionsView = DefaultPublicationInteractionsView,
  } = views;

  return (
    <Suspense fallback={<RouteChunkFallback />}>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<HomeView />} />
          <Route path="/explore" element={<ProtectedRoute><ExploreView /></ProtectedRoute>} />
          <Route path="/t/:tag" element={<ProtectedRoute><TopicHubView /></ProtectedRoute>} />
          <Route path="/notifications" element={<ProtectedRoute><NotificationsView /></ProtectedRoute>} />
          <Route path="/chats" element={<ProtectedRoute><ChatsView /></ProtectedRoute>} />
          <Route path="/radio" element={<ProtectedRoute><RadioView /></ProtectedRoute>} />
          <Route path="/bookmarks" element={<ProtectedRoute><BookmarksView /></ProtectedRoute>} />
          <Route path="/invites" element={<ProtectedRoute><InvitesView /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><SettingsView /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute requiredRole="admin"><AdminView /></ProtectedRoute>} />
          <Route path="/moderation" element={<ProtectedRoute requiredRole={['admin', 'mod']}><ModerationView /></ProtectedRoute>} />
          <Route path="/publication/:id" element={<PublicationDetailView />} />
          <Route path="/publication/:id/interactions" element={<PublicationInteractionsView />} />
          <Route path="/external" element={<ExternalWarningView />} />
          <Route path="/privacy" element={<PrivacyPolicyView />} />
          <Route path="/terms" element={<TermsAndConditionsView />} />
          <Route path="/:username/followers" element={<ProtectedRoute><FollowListView /></ProtectedRoute>} />
          <Route path="/:username/following" element={<ProtectedRoute><FollowListView /></ProtectedRoute>} />
          <Route path="/:username" element={<ProfileView />} />
        </Route>
        <Route path="/signin" element={<SigninView />} />
        <Route path="/signup" element={<SignupView />} />
        <Route path="/verify" element={<VerifyView />} />
        <Route path="/reset-password" element={<ResetPasswordView />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};
