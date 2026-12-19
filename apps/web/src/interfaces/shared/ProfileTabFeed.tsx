import React from 'react';
import { Publication } from '@oomfy/shared';
import { ProfileTab } from '../../components/profile/ProfileTabs.js';
import { ProfileFeed } from '../../components/profile/ProfileFeed.js';
import { ProfileMediaGrid } from '../../components/profile/ProfileMediaGrid.js';
import { useCursorFeed } from '../../hooks/useCursorFeed.js';

interface ProfileTabFeedProps {
  tab: ProfileTab;
  username: string;
  displayUsername: string;
  pinnedPublication?: Publication | null;
  pinnedByName?: string;
}

export const ProfileTabFeed: React.FC<ProfileTabFeedProps> = ({
  tab,
  username,
  displayUsername,
  pinnedPublication,
  pinnedByName,
}) => {
  const { posts, isLoading, isFetchingNextPage, loadMoreRef } = useCursorFeed({
    queryKey: ['user-posts', username, tab],
    buildUrl: (olderId) => {
      const p = new URLSearchParams({ limit: '20' });
      if (olderId) p.append('older_id', olderId);
      if (tab === 'likes' && displayUsername) p.append('liked_by', displayUsername);
      else if (tab === 'media' && displayUsername) {
        p.append('author_username', displayUsername);
        p.append('has_media', 'true');
      } else if (displayUsername) {
        p.append('author_username', displayUsername);
        p.append('type', tab === 'replies' ? 'reply' : 'posts');
      }
      return `/publications?${p.toString()}`;
    },
    refetchOnMount: 'always',
    enabled: Boolean(username),
  });

  const visiblePosts =
    tab === 'likes' ? posts : posts.filter((p) => p?.author?.username?.toLowerCase() === username);

  if (tab === 'media') {
    return (
      <ProfileMediaGrid
        posts={visiblePosts}
        loadingPosts={isLoading}
        isFetchingNextPage={isFetchingNextPage}
        loadMoreRef={loadMoreRef}
      />
    );
  }

  return (
    <ProfileFeed
      activeTab={tab}
      posts={visiblePosts}
      pinnedPublication={pinnedPublication}
      pinnedByName={pinnedByName}
      loadingPosts={isLoading}
      isFetchingNextPage={isFetchingNextPage}
      loadMoreRef={loadMoreRef}
    />
  );
};
