import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Publication, PublicUser } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useUIStore } from '../stores/uiStore.js';
import { useDialogStore } from '../stores/dialogStore.js';
import { PublicationCacheService } from '../services/PublicationCacheService.js';
import { PublicationController } from '../controllers/PublicationController.js';
import { OsNotificationSyncService } from '../services/OsNotificationSyncService.js';
import { submitOptimisticReply, OptimisticMeta } from '../controllers/optimisticPublicationHelpers.js';
import { publicationIdentityMap } from '../models/PublicationIdentityMap.js';
import { userIdentityMap } from '../models/UserIdentityMap.js';
import { RouteScrollStore } from '../stores/routeScrollStore.js';
import { usePublicationModel } from './usePublicationModel.js';
import { useViewActive, useRevalidateOnViewResume } from '../contexts/ViewActivityContext.js';

const EMPTY_PUBLICATIONS: Publication[] = [];

export function usePublicationDetailViewModel(id: string) {
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const location = useLocation();
  const queryClient = useQueryClient();
  const isViewActive = useViewActive();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const openPostModal = useUIStore((s) => s.openPostModal);
  const targetArticleRef = useRef<HTMLElement>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['publication', id],
    queryFn: async () => {
      const fetchedAt = Date.now();
      const d = (await ApiClient.get<{ data: any }>(`/publications/${id}`)).data;
      if (d) {
        const items = [d.publication, ...(d.ancestors || []), ...(d.replies || d.thread || [])];
        publicationIdentityMap.ingest(items, fetchedAt);
        const authors = items
          .flatMap((p) => [p?.author, p?.target_publication?.author])
          .filter(Boolean) as unknown as PublicUser[];
        if (authors.length > 0) userIdentityMap.ingest(authors, fetchedAt);
      }
      return d;
    },
    placeholderData: () => PublicationCacheService.getPlaceholderDetailData(queryClient, id),
    staleTime: 60 * 1000,
    refetchOnMount: 'always',
    enabled: Boolean(id),
  });

  useRevalidateOnViewResume(() => refetch(), 60_000);

  useEffect(() => {
    if (isViewActive && isAuthenticated && id) {
      void OsNotificationSyncService.clearNotifications('publication', id);
    }
  }, [isViewActive, isAuthenticated, id]);

  const rawPub: Publication | undefined = data?.publication;
  const cachedPub = publicationIdentityMap.get(id);
  const publication = usePublicationModel(rawPub || cachedPub || id) || rawPub || cachedPub;
  const ancestors: Publication[] = data?.ancestors || EMPTY_PUBLICATIONS;
  const replies: Publication[] = data?.replies || data?.thread || EMPTY_PUBLICATIONS;

  useEffect(() => {
    if (!isViewActive || !publication || !targetArticleRef.current || ancestors.length === 0) return;
    if (navigationType === 'POP' && RouteScrollStore.get(`${location.pathname}${location.search}`) > 0) return;
    const timer = setTimeout(
      () => targetArticleRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }),
      100
    );
    return () => clearTimeout(timer);
  }, [isViewActive, id, Boolean(publication), ancestors.length, navigationType, location.pathname, location.search]);

  const canDelete = Boolean(
    publication && user && (user.id === publication.author.id || ['admin', 'mod'].includes(user.role))
  );

  const handleDelete = async () => {
    if (!publication) return;
    const dialog = useDialogStore.getState();
    const ok = await dialog.confirm({
      title: 'Eliminar publicación',
      message: '¿Estás seguro de que deseas eliminar esta publicación? Esta acción no se puede deshacer.',
      isDanger: true,
    });
    if (!ok) return;
    try {
      await PublicationController.deletePublication(publication.id, queryClient);
      navigate(-1);
    } catch (err: unknown) {
      dialog.alert((err as Error).message, 'Error al eliminar');
    }
  };

  const handleSubmitReply = (fd: FormData, meta: OptimisticMeta) => {
    if (!publication) return;
    submitOptimisticReply(queryClient, fd, user, publication, meta);
  };

  const handleQuote = () => {
    if (!publication) return;
    if (isAuthenticated) openPostModal(publication);
    else navigate('/signin');
  };

  return {
    data,
    publication,
    ancestors,
    replies,
    isLoading,
    isFetching,
    error,
    refetch,
    isAuthenticated,
    canDelete,
    targetArticleRef,
    handleDelete,
    handleSubmitReply,
    handleQuote,
  };
}
