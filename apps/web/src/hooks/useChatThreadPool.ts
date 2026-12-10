import { useCallback, useRef } from 'react';

interface MountedThread {
  key: string;
  chatId: string;
  fallback: any;
}

interface Options {
  userId?: string | null;
  chats: any[];
  selectedChat: any;
  selectedChatId: string | null;
  maxMounted?: number;
  preloadTop?: number;
}

export function useChatThreadPool({
  userId,
  chats,
  selectedChat,
  selectedChatId,
  maxMounted = 10,
  preloadTop = 3,
}: Options) {
  const lastUserIdRef = useRef<string | null>(userId ?? null);
  const mountedThreadsRef = useRef<MountedThread[]>([]);
  const lruKeysRef = useRef<string[]>([]);

  if ((userId ?? null) !== lastUserIdRef.current) {
    lastUserIdRef.current = userId ?? null;
    mountedThreadsRef.current = [];
    lruKeysRef.current = [];
  }

  const ensureMountedThread = useCallback((chat: any, touchLru: boolean) => {
    if (!chat?.id) return;
    const key = chat.id.toLowerCase();
    const existing = mountedThreadsRef.current.find((item) => item.key === key);
    if (existing) {
      existing.fallback = chat;
    } else {
      mountedThreadsRef.current = [...mountedThreadsRef.current, { key, chatId: chat.id, fallback: chat }];
    }
    if (touchLru || !lruKeysRef.current.includes(key)) {
      lruKeysRef.current = [...lruKeysRef.current.filter((k) => k !== key), key];
    }
    const activeKey = selectedChatId?.toLowerCase() ?? null;
    while (mountedThreadsRef.current.length > maxMounted) {
      const evictKey = lruKeysRef.current.find((k) => k !== activeKey);
      if (!evictKey) break;
      lruKeysRef.current = lruKeysRef.current.filter((k) => k !== evictKey);
      mountedThreadsRef.current = mountedThreadsRef.current.filter((item) => item.key !== evictKey);
    }
  }, [selectedChatId, maxMounted]);

  if (userId && chats.length > 0 && preloadTop > 0) {
    for (const topChat of chats.slice(0, preloadTop)) {
      if (mountedThreadsRef.current.length < maxMounted || mountedThreadsRef.current.some((m) => m.key === topChat.id?.toLowerCase())) {
        ensureMountedThread(topChat, false);
      }
    }
  }

  if (userId && selectedChat) {
    ensureMountedThread(selectedChat, true);
  }

  const selectedKey = selectedChatId?.toLowerCase() ?? null;
  const isSelectedMounted = Boolean(
    selectedKey && userId && mountedThreadsRef.current.some((item) => item.key === selectedKey)
  );

  return {
    mountedThreads: mountedThreadsRef.current,
    selectedKey,
    isSelectedMounted,
  };
}
