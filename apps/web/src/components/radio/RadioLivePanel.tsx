import React, { useState } from 'react';
import { ListMusic, MessageSquare, Plus, Send, Trash2 } from 'lucide-react';
import { RADIO_REACTION_EMOJIS, RadioChatMessagePayload, RadioReactionEmoji, RadioReactionPayload, RadioTrack } from '@oomfy/shared';

interface Props {
  queue: RadioTrack[];
  isHost: boolean;
  isAuthenticated: boolean;
  chatMessages: RadioChatMessagePayload[];
  reactions: RadioReactionPayload[];
  onAddTrack: (urlOrId: string) => Promise<void>;
  onRemoveTrack: (itemId: string) => Promise<void>;
  onSendChat: (content: string) => Promise<void>;
  onSendReaction: (emoji: RadioReactionEmoji) => void;
}

export const RadioLivePanel: React.FC<Props> = ({
  queue,
  isHost,
  isAuthenticated,
  chatMessages,
  reactions,
  onAddTrack,
  onRemoveTrack,
  onSendChat,
  onSendReaction,
}) => {
  const [tab, setTab] = useState<'queue' | 'chat'>('queue');
  const [trackInput, setTrackInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  const submitTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackInput.trim() || busy) return;
    setBusy(true);
    setPanelError(null);
    try {
      await onAddTrack(trackInput.trim());
      setTrackInput('');
    } catch (err: any) {
      setPanelError(err?.message || 'URL de YouTube inválida.');
    } finally {
      setBusy(false);
    }
  };

  const submitChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || busy) return;
    setBusy(true);
    setPanelError(null);
    try {
      await onSendChat(chatInput.trim());
      setChatInput('');
    } catch (err: any) {
      setPanelError(err?.message || 'No se pudo enviar el mensaje.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col border-t border-dark-border pt-2 gap-2 relative">
      {reactions.length > 0 && (
        <div aria-hidden="true" className="flex flex-wrap gap-1 justify-end pointer-events-none">
          {reactions.slice(-6).map((r) => (
            <span key={r.id} className="oomfy-radio-reaction text-xs px-1.5 py-0.5 bg-dark-card border border-dark-border">
              {r.emoji}
            </span>
          ))}
        </div>
      )}

      <div role="tablist" aria-label="Panel de radio" className="flex border-b border-dark-border text-[11px] font-bold uppercase">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'queue'}
          onClick={() => setTab('queue')}
          className={`flex-1 py-1.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
            tab === 'queue' ? 'border-brand-500 text-brand-400' : 'border-transparent text-dark-muted hover:text-white'
          }`}
        >
          <ListMusic className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Cola ({queue.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'chat'}
          onClick={() => setTab('chat')}
          className={`flex-1 py-1.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
            tab === 'chat' ? 'border-brand-500 text-brand-400' : 'border-transparent text-dark-muted hover:text-white'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Chat</span>
        </button>
      </div>

      {panelError && <p role="alert" className="text-[11px] text-red-400 font-sans">{panelError}</p>}

      {tab === 'queue' ? (
        <div role="tabpanel" className="flex flex-col gap-2">
          {isHost && (
            <form onSubmit={(e) => void submitTrack(e)} className="flex gap-1">
              <input
                type="text"
                value={trackInput}
                onChange={(e) => setTrackInput(e.target.value)}
                aria-label="URL o ID de YouTube (video o playlist)"
                placeholder="Pegar video o playlist de YouTube..."
                className="flex-1 min-w-0 px-2 py-1 bg-dark-card border border-dark-border text-[11px] text-white focus:outline-none focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={busy || !trackInput.trim()}
                aria-label="Agregar a la cola"
                className="px-2 py-1 bg-brand-500 text-black font-bold text-[11px] disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </form>
          )}
          {queue.length === 0 ? (
            <p className="text-[11px] text-dark-muted font-sans py-1">No hay canciones en espera.</p>
          ) : (
            <ul className="max-h-32 overflow-y-auto divide-y divide-dark-border/60">
              {queue.map((item) => (
                <li key={item.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-dark-text" title={item.title}>{item.title}</span>
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => void onRemoveTrack(item.id)}
                      aria-label={`Quitar ${item.title}`}
                      className="text-dark-muted hover:text-red-400 flex-shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div role="tabpanel" className="flex flex-col gap-2">
          <div role="log" aria-live="polite" className="max-h-32 overflow-y-auto flex flex-col gap-1 text-[11px] font-sans">
            {chatMessages.length === 0 ? (
              <p className="text-dark-muted">Sin mensajes todavía.</p>
            ) : (
              chatMessages.map((m) => (
                <p key={m.id} className="leading-snug break-words">
                  <span className="font-bold text-brand-400 font-mono">@{m.username}: </span>
                  <span className="text-dark-text">{m.content}</span>
                </p>
              ))
            )}
          </div>
          {isAuthenticated && (
            <>
              <div className="flex items-center gap-1 flex-wrap">
                {RADIO_REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onSendReaction(emoji)}
                    aria-label={`Reaccionar con ${emoji}`}
                    className="px-1.5 py-0.5 text-xs bg-dark-card border border-dark-border hover:border-brand-500"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form onSubmit={(e) => void submitChat(e)} className="flex gap-1">
                <input
                  type="text"
                  maxLength={240}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  aria-label="Enviar mensaje al chat de la radio"
                  placeholder="Comentar en vivo..."
                  className="flex-1 min-w-0 px-2 py-1 bg-dark-card border border-dark-border text-[11px] text-white focus:outline-none focus:border-brand-500"
                />
                <button
                  type="submit"
                  disabled={busy || !chatInput.trim()}
                  aria-label="Enviar comentario"
                  className="px-2 py-1 bg-brand-500 text-black font-bold text-[11px] disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
};
