import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../stores/authStore.js';
import { SigninFormCard } from '../components/auth/SigninFormCard.js';

export const SigninView: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (isAuthenticated) return <Navigate to="/" replace />;

  return (
    <main className="flex flex-col items-center justify-center min-h-[80vh] px-4 font-mono">
      <SigninFormCard isDedicatedPage />
    </main>
  );
};
