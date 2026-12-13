import { useContext, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { Publication } from '@oomfy/shared';
import { useAuthStore } from '../stores/authStore.js';
import { useDialogStore } from '../stores/dialogStore.js';
import { PublicationController } from '../controllers/PublicationController.js';
import { canUserUnmentionFromPublication } from '../utils/replyMentionHelpers.js';

export function useUnmentionThread(post?: Publication | null) {
  const queryClient = useContext(QueryClientContext);
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [isPending, setIsPending] = useState(false);

  const canUnmention = Boolean(isAuthenticated && user && canUserUnmentionFromPublication(post, user));

  const handleUnmention = async () => {
    if (!post || !canUnmention || isPending) return;
    const dialog = useDialogStore.getState();
    const confirmed = await dialog.confirm({
      title: 'Dejar de mencionarme',
      message: 'Se quitará tu mención de todas las respuestas existentes en este hilo y no recibirás nuevas menciones ni notificaciones aquí. Esta acción no se puede deshacer.',
      confirmText: 'Dejar de mencionarme',
      isDanger: true,
    });
    if (!confirmed) return;
    setIsPending(true);
    try {
      await PublicationController.unmentionThread(post.id, queryClient);
    } catch (err: any) {
      await dialog.alert(err?.message || 'No se pudo completar la acción', 'Error');
    } finally {
      setIsPending(false);
    }
  };

  return { canUnmention, isPending, handleUnmention };
}
