import React from 'react';
import { SITE_URL } from '@oomfy/shared';
import { SeoHead } from '../../components/common/SeoHead.js';
import { CachedTabPanel } from '../../components/common/CachedTabPanel.js';
import { ProfileInfo } from '../../components/profile/ProfileInfo.js';
import { ProfileInfoSkeleton } from '../../components/profile/ProfileInfoSkeleton.js';
import { ProfileTabs } from '../../components/profile/ProfileTabs.js';
import { GuestProfilePostsPreview } from '../../components/profile/GuestProfilePostsPreview.js';
import { EditProfileModal } from '../../components/profile/EditProfileModal.js';
import { ImageViewerModal } from '../../components/common/ImageViewerModal.js';
import { MediaErrorFallback } from '../../components/common/MediaErrorFallback.js';
import { useMediaLoadState } from '../../hooks/useMediaLoadState.js';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';
import { PublicationCacheService } from '../../services/PublicationCacheService.js';
import { RoutePrefetchService } from '../../services/RoutePrefetchService.js';
import { PROFILE_TABS, useProfileViewModel } from '../../hooks/useProfileViewModel.js';
import { ProfileTabFeed } from './ProfileTabFeed.js';

type ProfileViewModel = ReturnType<typeof useProfileViewModel>;

interface ProfileContentProps {
  username: string;
  displayUsername: string;
  vm: ProfileViewModel;
}

export const ProfileContent: React.FC<ProfileContentProps> = ({
  username,
  displayUsername,
  vm,
}) => {
  const {
    queryClient,
    isAuthenticated,
    user,
    pinnedPublication,
    isOwnProfile,
    isThinProfile,
    activeTab,
    handleTabChange,
    isLoadingProfile,
    isProfileError,
    profileError,
    refetchProfile,
    isEditOpen,
    setIsEditOpen,
    zoomedImage,
    setZoomedImage,
  } = vm;
  const resolvedBannerUrl = resolveMediaUrl(user?.banner_url);
  const bannerMedia = useMediaLoadState<HTMLImageElement>({ src: resolvedBannerUrl });

  return (
    <>
      {user && (
        <SeoHead
          title={`${user.name} (@${user.username}) — Perfil y Publicaciones | Oomfy`}
          description={(user.bio || `Mira las últimas publicaciones, fotos y actividad de ${user.name} (@${user.username}) en Oomfy.`).slice(0, 155)}
          canonicalPath={`/${user.username}`}
          ogImage={`${SITE_URL}/og/user/${user.username}`}
          ogType="profile"
          noIndex={isThinProfile}
          jsonLd={{
            '@context': 'https://schema.org',
            '@type': 'ProfilePage',
            mainEntity: {
              '@type': 'Person',
              name: user.name,
              alternateName: `@${user.username}`,
              description: user.bio || '',
              image: user.icon_url || `${SITE_URL}/og/user/${user.username}`,
              url: `${SITE_URL}/${user.username}`,
            },
          }}
        />
      )}
      <div
        onClick={() => user?.banner_url && !bannerMedia.isError && setZoomedImage(user.banner_url)}
        aria-busy={resolvedBannerUrl && bannerMedia.isLoading ? 'true' : undefined}
        className={`oomfy-media-frame w-full aspect-[3/1] bg-dark-border relative overflow-hidden ${
          resolvedBannerUrl && !bannerMedia.isError ? 'cursor-pointer hover:opacity-95' : ''
        }`}
        title={resolvedBannerUrl && !bannerMedia.isError ? 'Ampliar portada' : undefined}
      >
        {resolvedBannerUrl && bannerMedia.isError ? (
          <MediaErrorFallback
            variant="compact"
            label="No se pudo cargar la portada"
            onRetry={bannerMedia.retry}
            className="w-full h-full"
          />
        ) : resolvedBannerUrl ? (
          <img
            key={bannerMedia.retryCount}
            ref={bannerMedia.ref}
            src={resolvedBannerUrl}
            alt="Banner"
            loading="eager"
            decoding={bannerMedia.isCached ? 'sync' : 'async'}
            fetchpriority="high"
            onLoad={bannerMedia.handleLoad}
            onError={bannerMedia.handleError}
            className={`w-full h-full object-cover transition-opacity duration-150 motion-reduce:transition-none ${
              bannerMedia.isLoading ? 'opacity-0' : 'opacity-100'
            }`}
          />
        ) : null}
      </div>
      {!user && isLoadingProfile && <ProfileInfoSkeleton />}
      {!user && isProfileError && (
        <div className="p-6 border-b border-dark-border bg-dark-bg text-center font-mono">
          <p className="text-xs text-red-400">
            {(profileError as { status?: number } | null)?.status === 404
              ? `Usuario @${displayUsername} no encontrado.`
              : `No se pudo cargar el perfil de @${displayUsername}.`}
          </p>
          <button
            type="button"
            onClick={() => void refetchProfile()}
            className="mt-3 px-4 py-1.5 text-xs font-bold border border-dark-border bg-dark-card hover:border-brand-500 text-white hover:text-brand-400 pixel-button transition-colors"
          >
            Reintentar
          </button>
        </div>
      )}
      {user && (
        <ProfileInfo
          key={`profile-info-${user.id || username}`}
          user={user}
          isOwnProfile={isOwnProfile}
          onEditClick={() => setIsEditOpen(true)}
          onAvatarClick={setZoomedImage}
        />
      )}
      {(!isProfileError || Boolean(user)) && (
        isAuthenticated ? (
          <>
            <ProfileTabs
              activeTab={activeTab}
              onTabChange={handleTabChange}
              onPrefetchTab={(tab) => username && RoutePrefetchService.prefetchProfileTab(queryClient, username, tab)}
            />
            <div className="relative flex-1">
              {PROFILE_TABS.map((tab) => (
                <CachedTabPanel key={tab} active={activeTab === tab}>
                  <ProfileTabFeed
                    tab={tab}
                    username={username}
                    displayUsername={displayUsername}
                    pinnedPublication={pinnedPublication}
                    pinnedByName={user?.name}
                  />
                </CachedTabPanel>
              ))}
            </div>
          </>
        ) : (
          <GuestProfilePostsPreview username={username} displayUsername={displayUsername} />
        )
      )}
      {isOwnProfile && isEditOpen && user && (
        <EditProfileModal
          key={`edit-profile-${user.id}`}
          user={user}
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          onUpdated={() => {
            queryClient.invalidateQueries({ queryKey: ['profile'] });
            PublicationCacheService.invalidatePublicationLists(queryClient);
          }}
        />
      )}
      <ImageViewerModal imageUrl={zoomedImage} onClose={() => setZoomedImage(null)} />
    </>
  );
};
