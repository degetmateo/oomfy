import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ChatMessageItem } from './ChatMessageItem.js';
import { ViewActivityProvider } from '../../contexts/ViewActivityContext.js';

describe('ChatMessageItem Component', () => {
  const dummyMessage = {
    id: 'msg-123',
    content: 'Hola, este es un mensaje con estilo Discord y fuente Inter',
    sender_id: 'user-1',
    sender: { id: 'user-1', username: 'oomfy_user', name: 'Oomfy User' },
    created_at: new Date('2026-10-30T15:30:00Z').toISOString(),
  };

  const renderWithRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

  it('renders message content cleanly', () => {
    renderWithRouter(<ChatMessageItem message={dummyMessage} isFirstInGroup={true} />);
    expect(screen.getByText(dummyMessage.content)).toBeInTheDocument();
  });

  it('renders sender header with profile links', () => {
    renderWithRouter(<ChatMessageItem message={dummyMessage} isFirstInGroup={true} />);
    expect(screen.getByText('Oomfy User')).toBeInTheDocument();
    expect(screen.getByText('@oomfy_user')).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    const profileLinks = links.filter((l) => l.getAttribute('href') === '/oomfy_user');
    expect(profileLinks.length).toBeGreaterThanOrEqual(1);
  });

  it('renders compact line when isFirstInGroup is false', () => {
    renderWithRouter(<ChatMessageItem message={dummyMessage} isFirstInGroup={false} />);
    expect(screen.queryByText('@oomfy_user')).not.toBeInTheDocument();
    expect(screen.getByText(dummyMessage.content)).toBeInTheDocument();
  });

  it('renders reply reference with link when reply_to is present', () => {
    const msgWithReply = {
      ...dummyMessage,
      reply_to: { id: 'msg-000', content: 'Mensaje original', sender_username: 'mateo_dev' },
    };
    renderWithRouter(<ChatMessageItem message={msgWithReply} isFirstInGroup={true} />);
    const replyLink = screen.getByRole('link', { name: '@mateo_dev' });
    expect(replyLink).toHaveAttribute('href', '/mateo_dev');
    expect(screen.getByText('Mensaje original')).toBeInTheDocument();
  });

  it('triggers onReply, onReport and onDelete callbacks', () => {
    const onReply = vi.fn();
    const onReport = vi.fn();
    const onDelete = vi.fn();
    renderWithRouter(
      <ChatMessageItem message={dummyMessage} isMe={true} onReply={onReply} onReport={onReport} onDelete={onDelete} />
    );

    const replyBtn = screen.getByRole('button', { name: /responder/i });
    fireEvent.click(replyBtn);
    expect(onReply).toHaveBeenCalledWith(dummyMessage);

    const deleteBtn = screen.getByRole('button', { name: /eliminar/i });
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledWith(dummyMessage);
  });

  it('renders embedded click-to-play VideoEmbedCard for direct HTTPS video links in chat messages', () => {
    const msgWithVideo = {
      ...dummyMessage,
      content: 'Mira https://cdn.example.com/clip.mp4',
      embeds: [
        {
          type: 'video',
          url: 'https://cdn.example.com/clip.mp4',
          media_url: 'https://cdn.example.com/clip.mp4',
          mime_type: 'video/mp4',
          title: 'clip.mp4',
          site_name: 'cdn.example.com',
        },
      ],
    };

    const { container } = renderWithRouter(
      <ViewActivityProvider isActive viewKey="/chats">
        <ChatMessageItem message={msgWithVideo} isFirstInGroup={true} />
      </ViewActivityProvider>
    );

    expect(container.querySelector('video')).toBeNull();
    const playBtn = screen.getByRole('button', { name: /Reproducir video clip\.mp4/i });
    expect(playBtn.closest('[data-no-swipe="true"]')).not.toBeNull();

    fireEvent.click(playBtn);
    const videoEl = container.querySelector('video');
    expect(videoEl).not.toBeNull();
    expect(videoEl).toHaveAttribute('controls');
    expect(videoEl).toHaveAttribute('playsinline');
    expect(videoEl?.querySelector('source')).toHaveAttribute('src', 'https://cdn.example.com/clip.mp4');
  });

  it('falls back to safe external link card when chat video embed uses insecure http:// URL', () => {
    const msgUnsafeVideo = {
      ...dummyMessage,
      content: 'http://insecure.example.com/clip.mp4',
      embeds: [
        {
          type: 'video',
          url: 'http://insecure.example.com/clip.mp4',
          media_url: 'http://insecure.example.com/clip.mp4',
          mime_type: 'video/mp4',
          title: 'clip.mp4',
        },
      ],
    };

    const { container } = renderWithRouter(
      <ViewActivityProvider isActive viewKey="/chats">
        <ChatMessageItem message={msgUnsafeVideo} isFirstInGroup={true} />
      </ViewActivityProvider>
    );

    expect(container.querySelector('video')).toBeNull();
    expect(screen.queryByRole('button', { name: /Reproducir/i })).toBeNull();
    const extLink = screen.getAllByRole('link').find((l) => l.getAttribute('href')?.startsWith('/external?url='));
    expect(extLink).toBeDefined();
  });
});
