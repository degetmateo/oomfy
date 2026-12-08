import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ChatsPrivacySettingsTab } from './ChatsPrivacySettingsTab.js';
import { ProfileHeaderActions } from '../profile/ProfileHeaderActions.js';
import { ChatThread } from '../chat/ChatThread.js';
import { ApiClient } from '../../services/api.js';
import { useAuthStore } from '../../stores/authStore.js';
import { chatIdentityMap } from '../../models/ChatIdentityMap.js';

describe('Chat Privacy UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    chatIdentityMap.clear();
    useAuthStore.setState({
      user: { id: 'u1', username: 'alice', name: 'Alice', role: 'member', chat_privacy: 'everyone' } as any,
      isAuthenticated: true,
      isLoading: false,
    });
  });

  it('allows selecting following or none and updates authStore via PUT /settings/chat-privacy', async () => {
    const putSpy = vi.spyOn(ApiClient, 'put').mockResolvedValue({
      success: true,
      data: { chat_privacy: 'following' },
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <ChatsPrivacySettingsTab />
      </QueryClientProvider>
    );

    const followingRadio = screen.getByRole('radio', { name: /Usuarios que sigo/i });
    fireEvent.click(followingRadio);

    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith('/settings/chat-privacy', { chat_privacy: 'following' });
    });
    expect(useAuthStore.getState().user?.chat_privacy).toBe('following');

    putSpy.mockResolvedValueOnce({ success: true, data: { notify_followers_on_connect: false } });
    const presenceSwitch = screen.getByLabelText('Notificar a mis seguidores al conectarme') as HTMLInputElement;
    expect(presenceSwitch.checked).toBe(true);
    fireEvent.click(presenceSwitch);
    await waitFor(() => {
      expect(putSpy).toHaveBeenCalledWith('/settings/presence', { notify_followers_on_connect: false });
    });
    expect(useAuthStore.getState().user?.notify_followers_on_connect).toBe(false);
  });

  it('disables message button on ProfileHeaderActions when canMessage is false', () => {
    render(
      <ProfileHeaderActions
        isOwnProfile={false}
        isAuthenticated={true}
        isFollowing={false}
        isHovering={false}
        isLoadingFollow={false}
        isStartingChat={false}
        isBlocked={false}
        hasBlockedViewer={false}
        isLoadingBlock={false}
        canMessage={false}
        chatPrivacyReason="following_only"
        onReportClick={vi.fn()}
        onBlockToggle={vi.fn()}
        onStartChat={vi.fn()}
        onFollowToggle={vi.fn()}
        onMouseEnter={vi.fn()}
        onMouseLeave={vi.fn()}
      />
    );

    const msgBtn = screen.getByRole('button', { name: 'Solo acepta mensajes de usuarios a los que sigue' });
    expect(msgBtn).toBeDisabled();
  });

  it('keeps messages visible and locks composer in ChatThread when can_message is false', async () => {
    vi.spyOn(ApiClient, 'get').mockResolvedValue({
      success: true,
      data: [{ id: 'm1', chat_id: 'c1', sender_id: 'u2', content: 'Mensaje previo', created_at: new Date().toISOString() }],
    });
    vi.spyOn(ApiClient, 'post').mockResolvedValue({ success: true });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <ChatThread
            currentUserId="u1"
            chat={{
              id: 'c1',
              type: 'private',
              can_message: false,
              cannot_message_reason: 'Este usuario no acepta mensajes privados en este momento.',
              participants: [],
            }}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByText('Mensaje previo')).toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('Este usuario no acepta mensajes privados en este momento.');
    expect(screen.queryByPlaceholderText('Escribe un mensaje...')).not.toBeInTheDocument();
  });
});
