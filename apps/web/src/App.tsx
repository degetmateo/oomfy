import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppLayout } from './components/layout/AppLayout.js';
import { HomeView } from './views/HomeView.js';
import { ExploreView } from './views/ExploreView.js';
import { NotificationsView } from './views/NotificationsView.js';
import { ChatsView } from './views/ChatsView.js';
import { ProfileView } from './views/ProfileView.js';
import { PublicationDetailView } from './views/PublicationDetailView.js';
import { ProtectedRoute } from './components/auth/ProtectedRoute.js';
import { AppBootScreen } from './components/common/AppBootScreen.js';
import { useRealtimeSync } from './hooks/useRealtimeSync.js';
import { useSessionInitializer } from './hooks/useSessionInitializer.js';
import { useAuthStore } from './stores/authStore.js';
import { QueryPersistenceService } from './services/QueryPersistenceService.js';

const TopicHubView = lazy(() => import('./views/TopicHubView.js').then((m) => ({ default: m.TopicHubView })));
const RadioView = lazy(() => import('./views/RadioView.js').then((m) => ({ default: m.RadioView })));
const BookmarksView = lazy(() => import('./views/BookmarksView.js').then((m) => ({ default: m.BookmarksView })));
const InvitesView = lazy(() => import('./views/InvitesView.js').then((m) => ({ default: m.InvitesView })));
const SettingsView = lazy(() => import('./views/SettingsView.js').then((m) => ({ default: m.SettingsView })));
const AdminView = lazy(() => import('./views/AdminView.js').then((m) => ({ default: m.AdminView })));
const ModerationView = lazy(() => import('./views/ModerationView.js').then((m) => ({ default: m.ModerationView })));
const FollowListView = lazy(() => import('./views/FollowListView.js').then((m) => ({ default: m.FollowListView })));
const PublicationInteractionsView = lazy(() =>
  import('./views/PublicationInteractionsView.js').then((m) => ({ default: m.PublicationInteractionsView }))
);
const ExternalWarningView = lazy(() =>
  import('./views/ExternalWarningView.js').then((m) => ({ default: m.ExternalWarningView }))
);
const SigninView = lazy(() => import('./views/SigninView.js').then((m) => ({ default: m.SigninView })));
const SignupView = lazy(() => import('./views/SignupView.js').then((m) => ({ default: m.SignupView })));
const VerifyView = lazy(() => import('./views/VerifyView.js').then((m) => ({ default: m.VerifyView })));
const ResetPasswordView = lazy(() =>
  import('./views/ResetPasswordView.js').then((m) => ({ default: m.ResetPasswordView }))
);
const PrivacyPolicyView = lazy(() =>
  import('./views/PrivacyPolicyView.js').then((m) => ({ default: m.PrivacyPolicyView }))
);
const TermsAndConditionsView = lazy(() =>
  import('./views/TermsAndConditionsView.js').then((m) => ({ default: m.TermsAndConditionsView }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 5 * 60 * 1000, gcTime: 30 * 60 * 1000 },
  },
});

const RealtimeBridge: React.FC = () => {
  useRealtimeSync();
  return null;
};

const RouteChunkFallback: React.FC = () => (
  <div role="status" className="p-8 text-center text-xs text-dark-muted font-mono">
    Cargando...
  </div>
);

export const App: React.FC = () => {
  useSessionInitializer();
  const isBooting = useAuthStore((s) => s.isLoading);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    return QueryPersistenceService.attachQueryPersistence(queryClient);
  }, []);

  useEffect(() => {
    if (import.meta.env.MODE === 'test' || isBooting) return;
    QueryPersistenceService.hydrateFromLocalDb(queryClient, userId || 'guest').catch(() => {});
  }, [isBooting, userId]);

  return (
    <QueryClientProvider client={queryClient}>
      {isBooting ? (
        <AppBootScreen />
      ) : (
        <>
          <RealtimeBridge />
          <BrowserRouter>
            <Suspense fallback={<RouteChunkFallback />}>
              <Routes>
                <Route element={<AppLayout />}>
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
          </BrowserRouter>
        </>
      )}
    </QueryClientProvider>
  );
};
