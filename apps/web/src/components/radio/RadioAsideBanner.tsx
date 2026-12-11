import React from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { useAuthStore } from '../../stores/authStore.js';
import { RadioWorkspace } from './RadioWorkspace.js';

const RadioAsideBannerBase: React.FC = () => {
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const storeAuth = useAuthStore((s) => s.isAuthenticated);

  if (!isDesktop || !storeAuth) return null;

  return <RadioWorkspace variant="banner" />;
};

export const RadioAsideBanner = React.memo(RadioAsideBannerBase);
