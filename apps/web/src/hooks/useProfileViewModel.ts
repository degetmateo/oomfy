import { useCallback, useState } from 'react';
import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { PublicUser } from '@oomfy/shared';
import { ProfileTab } from '../components/profile/ProfileTabs.js';
import { ApiClient } from '../services/api.js';
import { useAuthStore } from '../stores/authStore.js';
import { useUserModel } from './useUserModel.js';
import { usePublicationModel } from './usePublicationModel.js';
import { userIdentityMap } from '../models/UserIdentityMap.js';
import { useCloseOnViewInactive, useRevalidateOnViewResume } from '../contexts/ViewActivityContext.js';
import { useViewSearchParams } from './useViewSearchParams.js';

export const PROFILE_TABS: readonly ProfileTab[] = ['posts', 'replies', 'media', 'likes'];

export function useProfileViewModel(username: string, displayUsername: string) {
  const [searchParams, setSearchParams] = useViewSearchParams();
  const currentUser = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  useCloseOnViewInactive(isEditOpen, () => setIsEditOpen(false));
  useCloseOnViewInactive(Boolean(zoomedImage), () => setZoomedImage(null));

  const tabParam = searchParams.get('tab');
  const activeTab: ProfileTab =
    tabParam === 'replies' || tabParam === 'media' || tabParam === 'likes' ? tabParam : 'posts';
  const handleTabChange = (tab: ProfileTab) =>
    setSearchParams(tab === 'posts' ? {} : { tab }, { replace: true });

  const {
    data: profile,
    isLoading: isLoadingProfile,
    isFetching: isFetchingProfile,
    isError: isProfileError,
    error: profileError,
    refetch: refetchProfile,
  } = useQuery<{ success: boolean; data: PublicUser }>({
    queryKey: ['profile', username],
    queryFn: async () => {
      const fetchedAt = Date.now();
      const res = await ApiClient.get<{ success: boolean; data: PublicUser }>(`/members/${displayUsername}`);
      if (res?.data) userIdentityMap.ingest([res.data], fetchedAt, true);
      return res;
    },
    placeholderData: () => {
      const cached =
        userIdentityMap.get(username) ||
        (currentUser && username && currentUser.username.toLowerCase() === username ? currentUser : undefined);
      return cached && cached.username.toLowerCase() === username ? { success: true, data: cached } : undefined;
    },
    staleTime: 60 * 1000,
    refetchOnMount: 'always',
    enabled: Boolean(username),
  });

  const isFetchingPosts =
    useIsFetching({ queryKey: [isAuthenticated ? 'user-posts' : 'guest-user-posts', username] }) > 0;

  const handleRefresh = useCallback(async () => {
    await Promise.all([
      refetchProfile(),
      queryClient.refetchQueries({
        queryKey: isAuthenticated ? ['user-posts', username, activeTab] : ['guest-user-posts', username],
      }),
    ]);
  }, [refetchProfile, queryClient, username, activeTab, isAuthenticated]);

  useRevalidateOnViewResume(handleRefresh, 60_000);

  const candidateUser = useUserModel(profile?.data || username) || profile?.data;
  const user =
    candidateUser && candidateUser.username?.toLowerCase() === username ? candidateUser : undefined;
  const pinnedSource = isAuthenticated ? (user?.pinned_publication || user?.pinned_publication_id || null) : null;
  const resolvedPinned = usePublicationModel(pinnedSource);
  const pinnedPublication = pinnedSource ? (resolvedPinned || user?.pinned_publication || null) : null;
  const isOwnProfile = Boolean(
    currentUser &&
      user &&
      (currentUser.id === user.id || currentUser.username.toLowerCase() === user.username.toLowerCase())
  );
  const isThinProfile = Boolean(user && !user.publication_count && !user.follower_count && !user.bio);
  const headerSubtitle = user
    ? `${user.publication_count || 0} publicaciones`
    : isProfileError
      ? 'Perfil no disponible'
      : 'Cargando perfil...';

  return {
    queryClient,
    isAuthenticated,
    user,
    pinnedPublication,
    isOwnProfile,
    isThinProfile,
    headerSubtitle,
    activeTab,
    handleTabChange,
    isLoadingProfile,
    isProfileError,
    profileError,
    isRefreshing: isFetchingProfile || isFetchingPosts,
    refetchProfile,
    handleRefresh,
    isEditOpen,
    setIsEditOpen,
    zoomedImage,
    setZoomedImage,
  };
}
