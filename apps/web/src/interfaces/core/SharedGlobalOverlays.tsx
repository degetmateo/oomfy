import React from 'react';
import { CreatePostModal } from '../../components/publication/CreatePostModal.js';
import { PixelDialogModal } from '../../components/common/PixelDialogModal.js';
import { PublicationToastBanner } from '../../components/common/PublicationToastBanner.js';
import { PresenceToastStack } from '../../components/common/PresenceToastStack.js';
import { InAppNotificationToastStack } from '../../components/common/InAppNotificationToastStack.js';
import { TermsAcceptanceModal } from '../../components/legal/TermsAcceptanceModal.js';
import { StepUpChallengeModal } from '../../components/security/StepUpChallengeModal.js';
import { useAuthStore } from '../../stores/authStore.js';
import { useUIStore } from '../../stores/uiStore.js';

export const SharedGlobalOverlays: React.FC = () => {
  const isPostModalOpen = useUIStore((s) => s.isPostModalOpen);
  const closePostModal = useUIStore((s) => s.closePostModal);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return (
    <>
      {isPostModalOpen && <CreatePostModal isOpen={isPostModalOpen} onClose={closePostModal} />}
      <TermsAcceptanceModal />
      <StepUpChallengeModal />
      <PixelDialogModal />
      <PublicationToastBanner />
      {isAuthenticated && <InAppNotificationToastStack />}
      {isAuthenticated && <PresenceToastStack />}
    </>
  );
};
