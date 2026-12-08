import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRealtimeSync } from './useRealtimeSync.js';
import { SocketClient } from '../services/socket.js';
import { useAuthStore } from '../stores/authStore.js';
import { DEFAULT_SOUND_PREFERENCES, useSoundStore } from '../stores/soundStore.js';
import { usePresenceStore } from '../stores/presenceStore.js';
import { useToastStore } from '../stores/toastStore.js';
import { SoundEngine } from '../utils/soundEngine.js';
import * as nudgeEffect from '../utils/nudgeEffect.js';
import { chatIdentityMap } from '../models/ChatIdentityMap.js';

const Harness: React.FC = () => {
  useRealtimeSync();
  return null;
};

describe('useRealtimeSync sound alerts & MSN nudges', () => {
  let handlers: Record<string, Function>;
  let mockSocket: any;

  beforeEach(() => {
    vi.restoreAllMocks();
    chatIdentityMap.clear();
    usePresenceStore.getState().clear();
    useToastStore.getState().dismissToast();
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, initialized: true });
    useAuthStore.setState({
      user: { id: 'me-1', username: 'me', name: 'Me', role: 'member' } as any,
      token: 'tok-1',
      isAuthenticated: true,
      isLoading: false,
    });
    handlers = {};
    mockSocket = {
      connected: true,
      on: (ev: string, fn: Function) => { handlers[ev] = fn; },
      off: vi.fn(),
      emit: vi.fn(),
    };
    vi.spyOn(SocketClient, 'getSocket').mockReturnValue(mockSocket);
    vi.spyOn(SocketClient, 'getActiveChatId').mockReturnValue(null);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
  });

  function mountHook() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={qc}>
        <Harness />
      </QueryClientProvider>
    );
  }

  it('does NOT play incoming message sound when sounds are disabled', () => {
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, enabled: false, initialized: true });
    const playSpy = vi.spyOn(SoundEngine, 'playChatMessage').mockReturnValue(true);
    mountHook();

    handlers['new_chat_message']({
      id: 'm-1',
      chat_id: 'chat-a',
      sender_id: 'other-1',
      content: 'Hola',
      created_at: new Date().toISOString(),
    });

    expect(playSpy).not.toHaveBeenCalled();
  });

  it('plays sound once for incoming message when enabled and user is NOT viewing that chat, and stays silent when viewing it', () => {
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, enabled: true, chatMessageSound: true, initialized: true });
    const playSpy = vi.spyOn(SoundEngine, 'playChatMessage').mockReturnValue(true);
    mountHook();

    // User is viewing chat-a -> NO sound
    vi.spyOn(SocketClient, 'getActiveChatId').mockReturnValue('chat-a');
    handlers['new_chat_message']({
      id: 'm-active',
      chat_id: 'chat-a',
      sender_id: 'other-1',
      content: 'Estoy viendolo',
      created_at: new Date().toISOString(),
    });
    expect(playSpy).not.toHaveBeenCalled();

    // User is NOT viewing chat-b -> plays ONCE even if both new_chat_message & new-message arrive
    vi.spyOn(SocketClient, 'getActiveChatId').mockReturnValue('chat-a');
    const msgB = {
      id: 'm-other',
      chat_id: 'chat-b',
      sender_id: 'other-2',
      content: 'Mensaje en otro chat',
      created_at: new Date().toISOString(),
    };
    handlers['new_chat_message'](msgB);
    handlers['new-message'](msgB);
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it('suppresses chat:nudge completely when sounds are disabled, and plays + shakes + toasts when enabled', () => {
    const playNudgeSpy = vi.spyOn(SoundEngine, 'playNudge').mockReturnValue(true);
    const shakeSpy = vi.spyOn(nudgeEffect, 'triggerNudgeShake').mockReturnValue(true);
    mountHook();

    const nudgePayload = {
      chatId: 'chat-b',
      senderId: 'other-2',
      senderUsername: 'bob',
      senderName: 'Bob',
      createdAt: new Date().toISOString(),
    };

    // Disabled -> totally suppressed
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, enabled: false, initialized: true });
    handlers['chat:nudge'](nudgePayload);
    expect(playNudgeSpy).not.toHaveBeenCalled();
    expect(shakeSpy).not.toHaveBeenCalled();
    expect(useToastStore.getState().toast).toBeNull();

    // Enabled -> plays buzz, shakes, shows toast with action link
    useSoundStore.setState({ ...DEFAULT_SOUND_PREFERENCES, enabled: true, nudgeSound: true, nudgeShake: true, initialized: true });
    handlers['chat:nudge'](nudgePayload);
    expect(playNudgeSpy).toHaveBeenCalledTimes(1);
    expect(shakeSpy).toHaveBeenCalledTimes(1);
    expect(useToastStore.getState().toast?.message).toContain('@bob te envió un zumbido');
    expect(useToastStore.getState().toast?.actionHref).toBe('/chats?id=chat-b');
  });

  it('plays online chime, updates presenceStore, and queues connection toast on presence:user-online when enabled', () => {
    const onlineSoundSpy = vi.spyOn(SoundEngine, 'playUserOnline').mockReturnValue(true);
    mountHook();

    handlers['presence:user-online']({
      user: { id: 'u-bob', username: 'bob', name: 'Bob', icon_url: null, connected_at: new Date().toISOString() },
      reason: 'connect',
      timestamp: new Date().toISOString(),
    });

    expect(onlineSoundSpy).toHaveBeenCalledTimes(1);
    expect(usePresenceStore.getState().onlineFollowing).toHaveLength(1);
    expect(usePresenceStore.getState().connectionToasts).toHaveLength(1);

    // When onlineAlertSound is disabled, toast still appears but chime does not play
    onlineSoundSpy.mockClear();
    useSoundStore.getState().setOnlineAlertSound(false);
    handlers['presence:user-online']({
      user: { id: 'u-carol', username: 'carol', name: 'Carol', icon_url: null, connected_at: new Date().toISOString() },
      reason: 'return',
      timestamp: new Date().toISOString(),
    });
    expect(onlineSoundSpy).not.toHaveBeenCalled();
    expect(usePresenceStore.getState().connectionToasts).toHaveLength(2);
  });
});
