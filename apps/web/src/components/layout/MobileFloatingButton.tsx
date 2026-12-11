import React from 'react';
import { useLocation } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.js';
import { useRadioStore } from '../../stores/radioStore.js';
import { useUIStore } from '../../stores/uiStore.js';

const MobileFloatingButtonBase: React.FC = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const openPostModal = useUIStore((s) => s.openPostModal);
  const hasRadioMiniBar = useRadioStore((s) => s.isTunedIn && Boolean(s.currentRoom));
  const location = useLocation();

  if (!isAuthenticated) return null;

  const isHiddenRoute =
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/chats') ||
    location.pathname.startsWith('/messages') ||
    location.pathname.startsWith('/radio') ||
    location.pathname.startsWith('/moderation') ||
    location.pathname.startsWith('/admin');

  if (isHiddenRoute) return null;

  return (
    <button
      type="button"
      onClick={() => openPostModal()}
      title="Publicar"
      aria-label="Nueva publicación"
      className={`md:hidden mobile-keyboard-hide ${
        hasRadioMiniBar ? 'mobile-fab-safe-with-radio' : 'mobile-fab-safe'
      } fixed z-40 w-12 h-12 bg-brand-500 hover:bg-brand-600 text-black flex items-center justify-center border-2 border-black shadow-pixel pixel-button`}
    >
      <Plus className="w-6 h-6 stroke-[3]" aria-hidden="true" />
    </button>
  );
};

export const MobileFloatingButton = React.memo(MobileFloatingButtonBase);
