import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Topic, UpdateTopicInterestsInput, UserTopicAffinity } from '@oomfy/shared';
import { ApiClient } from '../services/api.js';
import { useAuthStore } from '../stores/authStore.js';

interface MyTopicsResponse {
  topics: UserTopicAffinity[];
  onboarded: boolean;
}

export function useUserTopics() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();

  const catalogQuery = useQuery<Topic[]>({
    queryKey: ['topics-catalog'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: Topic[] }>('/topics');
      return res?.data || [];
    },
    staleTime: 30 * 60 * 1000,
    enabled: isAuthenticated,
  });

  const myTopicsQuery = useQuery<MyTopicsResponse>({
    queryKey: ['topics-me'],
    queryFn: async () => {
      const res = await ApiClient.get<{ success: boolean; data: MyTopicsResponse }>('/topics/me');
      return res?.data || { topics: [], onboarded: false };
    },
    staleTime: 5 * 60 * 1000,
    enabled: isAuthenticated,
  });

  const mutation = useMutation({
    mutationFn: (payload: UpdateTopicInterestsInput) =>
      ApiClient.put<{ success: boolean; data: MyTopicsResponse }>('/topics/me/interests', payload),
    onSuccess: (res) => {
      if (res?.data) queryClient.setQueryData(['topics-me'], res.data);
      queryClient.invalidateQueries({ queryKey: ['feed', 'foryou'] }).catch(() => {});
    },
  });

  return {
    catalog: catalogQuery.data || [],
    myTopics: myTopicsQuery.data?.topics || [],
    onboarded: myTopicsQuery.data?.onboarded ?? true,
    isLoading: isAuthenticated && (catalogQuery.isLoading || myTopicsQuery.isLoading),
    saveInterests: (slugs: string[]) => mutation.mutateAsync({ topic_slugs: slugs }),
    skipOnboarding: () => mutation.mutateAsync({ skip: true }),
    isSaving: mutation.isPending,
    saveError: mutation.error ? (mutation.error as Error).message : null,
  };
}
