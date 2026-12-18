import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { OnlineFollowedUser } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { useAuthStore } from '../stores/authStore.js';
import { usePresenceStore } from '../stores/presenceStore.js';

export function useOnlineFollowing(enabled = true) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const onlineFollowing = usePresenceStore((s) => s.onlineFollowing);
  const isLoaded = usePresenceStore((s) => s.isLoaded);
  const setOnlineFollowing = usePresenceStore((s) => s.setOnlineFollowing);
  const shouldFetch = enabled && isAuthenticated;

  const { data, isLoading, isError, refetch } = useQuery<{ success: boolean; data: OnlineFollowedUser[] }>({
    queryKey: ['online-following'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: OnlineFollowedUser[] }>('/follows/online');
      if (res?.data) setOnlineFollowing(res.data);
      return res;
    },
    enabled: shouldFetch,
    staleTime: 60_000,
    refetchInterval: shouldFetch ? 90_000 : false,
  });

  useEffect(() => {
    if (data?.data) {
      setOnlineFollowing(data.data);
    }
  }, [data, setOnlineFollowing]);

  return { onlineFollowing, isLoaded, isLoading, isError, refetch };
}
