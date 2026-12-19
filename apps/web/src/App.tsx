import React, { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppBootScreen } from './components/common/AppBootScreen.js';
import { RadioRuntimeHost } from './components/radio/RadioRuntimeHost.js';
import { InterfaceModeProvider } from './interfaces/core/InterfaceModeContext.js';
import { InterfaceRouter } from './interfaces/core/InterfaceRouter.js';
import { SharedGlobalOverlays } from './interfaces/core/SharedGlobalOverlays.js';
import { preloadInterfaceBundle, resolveInterfaceMode } from './interfaces/core/interfaceMode.js';
import { useRealtimeSync } from './hooks/useRealtimeSync.js';
import { useSessionInitializer } from './hooks/useSessionInitializer.js';
import { useAuthStore } from './stores/authStore.js';
import { QueryPersistenceService } from './services/QueryPersistenceService.js';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 5 * 60 * 1000, gcTime: 30 * 60 * 1000 },
  },
});

const RealtimeBridge: React.FC = () => {
  useRealtimeSync();
  return null;
};

export const App: React.FC = () => {
  useSessionInitializer();
  const isBooting = useAuthStore((s) => s.isLoading);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    preloadInterfaceBundle(resolveInterfaceMode());
  }, []);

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
            <InterfaceModeProvider>
              <RadioRuntimeHost>
                <InterfaceRouter />
                <SharedGlobalOverlays />
              </RadioRuntimeHost>
            </InterfaceModeProvider>
          </BrowserRouter>
        </>
      )}
    </QueryClientProvider>
  );
};
