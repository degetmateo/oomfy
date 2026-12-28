import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EditProfileModal } from './EditProfileModal.js';
import { ApiClient } from '../../services/api.js';
import { PublicUser, Publication } from '@oomfy/shared';
import { userIdentityMap } from '../../models/UserIdentityMap.js';
import { publicationIdentityMap } from '../../models/PublicationIdentityMap.js';
import { ImageCropService } from '../../utils/ImageCropService.js';

describe('EditProfileModal Component', () => {
  const dummyUser: PublicUser = {
    id: 'user-456', username: 'junko', name: 'Junko Enoshima', role: 'admin',
    bio: 'Despair queen', location: 'Hope Peak', link: 'https://despair.net',
    icon_url: null, banner_url: null, created_at: new Date().toISOString(),
    follower_count: 10, followed_count: 5, publication_count: 20,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    userIdentityMap.clear();
    publicationIdentityMap.clear();
    userIdentityMap.ingest([dummyUser], Date.now(), true);
  });

  it('sends only modified text fields and retains both banner and icon buffers across sequential selections', async () => {
    const handleClose = vi.fn();
    const handleUpdated = vi.fn();
    const updatedUser = { ...dummyUser, name: 'Junko Updated', banner_url: 'https://cdn/b.gif', icon_url: 'https://cdn/i.gif' };
    const putSpy = vi.spyOn(ApiClient, 'put').mockResolvedValue({ success: true, data: updatedUser } as any);

    const { rerender } = render(
      <EditProfileModal user={dummyUser} isOpen={true} onClose={handleClose} onUpdated={handleUpdated} />
    );

    const fileInputs = document.body.querySelectorAll('input[type="file"]');
    const bannerInput = fileInputs[0] as HTMLInputElement;
    const iconInput = fileInputs[1] as HTMLInputElement;

    const bannerGif = new File(['GIF89a-banner'], 'banner.gif', { type: 'image/gif' });
    const iconGif = new File(['GIF89a-icon'], 'avatar.gif', { type: 'image/gif' });
    fireEvent.change(bannerInput, { target: { files: [bannerGif] } });
    fireEvent.change(iconInput, { target: { files: [iconGif] } });

    // Background model refresh while modal is open must NOT wipe buffered files
    rerender(<EditProfileModal user={{ ...dummyUser }} isOpen={true} onClose={handleClose} onUpdated={handleUpdated} />);

    fireEvent.change(screen.getByDisplayValue('Junko Enoshima'), { target: { value: 'Junko Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/members/me', expect.any(FormData)));
    const sentForm = putSpy.mock.calls[0][1] as FormData;
    expect(sentForm.get('name')).toBe('Junko Updated');
    expect(sentForm.get('bio')).toBeNull();
    expect(sentForm.get('location')).toBeNull();
    expect(sentForm.get('banner_action')).toBe('update');
    expect(sentForm.get('icon_action')).toBe('update');
    expect((sentForm.get('banner') as File)?.name).toBe('banner.gif');
    expect((sentForm.get('icon') as File)?.name).toBe('avatar.gif');
    expect(userIdentityMap.get('junko')?.name).toBe('Junko Updated');
    expect(handleUpdated).toHaveBeenCalledWith(updatedUser);
    expect(handleClose).toHaveBeenCalled();
  });

  it('preserves GIF in cropFromRect and propagates updated avatar/banner to publications even over stale payloads', async () => {
    const rawGif = new File(['GIF89a'], 'anim', { type: 'image/gif' });
    const cropped = await ImageCropService.cropFromRect({} as any, { width: 100, height: 100 }, { x: 0, y: 0, width: 50, height: 50 }, rawGif);
    expect(cropped).toBe(rawGif);
    expect(cropped.type).toBe('image/gif');

    const post: Publication = {
      id: 'p-junko-1',
      author: { id: 'user-456', username: 'junko', name: 'Junko Enoshima', role: 'admin', icon_url: '/members/junko/icon', banner_url: null },
      type: 'default', content: 'Post', created_at: new Date().toISOString(), parent_publication_id: null, root_publication_id: null,
      upvotes_count: 0, shares_count: 0, quotes_count: 0, comments_count: 0,
    };
    publicationIdentityMap.ingest([post], Date.now());
    const updatedUser = { ...dummyUser, name: 'Junko Live', banner_url: 'https://i.ibb.co/b.gif', icon_url: 'https://i.ibb.co/i.gif' };
    vi.spyOn(ApiClient, 'put').mockResolvedValue({ success: true, data: updatedUser } as any);

    render(<EditProfileModal user={dummyUser} isOpen={true} onClose={vi.fn()} onUpdated={vi.fn()} />);
    fireEvent.change(screen.getByDisplayValue('Junko Enoshima'), { target: { value: 'Junko Live' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(publicationIdentityMap.get('p-junko-1')?.author.icon_url).toBe('https://i.ibb.co/i.gif'));
    expect(publicationIdentityMap.get('p-junko-1')?.author.banner_url).toBe('https://i.ibb.co/b.gif');

    userIdentityMap.ingest([{ id: 'user-456', username: 'junko', name: 'Stale Name', role: 'admin', icon_url: '/members/junko/icon', banner_url: null } as any], Date.now() - 5000, false);
    publicationIdentityMap.ingest([{ ...post, id: 'p-junko-2', author: { ...post.author, icon_url: '/members/junko/icon', name: 'Stale Name' } }], Date.now() - 5000);
    expect(publicationIdentityMap.get('p-junko-2')?.author.icon_url).toBe('https://i.ibb.co/i.gif');
    expect(publicationIdentityMap.get('p-junko-2')?.author.name).toBe('Junko Live');
  });

  it('uses native <dialog> with closedby="any", ignores text-selection drag out, and closes on true outside click', () => {
    const handleClose = vi.fn();
    render(<EditProfileModal user={dummyUser} isOpen={true} onClose={handleClose} onUpdated={vi.fn()} />);

    const dialog = document.querySelector('dialog.oomfy-edit-profile-dialog') as HTMLDialogElement;
    expect(dialog).toBeInTheDocument();
    expect(dialog.getAttribute('closedby')).toBe('any');
    expect(dialog.getAttribute('role')).toBeNull();
    expect(dialog.getAttribute('aria-modal')).toBeNull();

    dialog.getBoundingClientRect = () => ({
      left: 100, right: 600, top: 100, bottom: 700, width: 500, height: 600, x: 100, y: 100, toJSON: () => ({}),
    });

    // Pointer down inside dialog (selecting text), drag and release outside + synthetic click must NOT close
    const dispatchPointer = (el: Element, type: string, clientX: number, clientY: number) => {
      fireEvent(el, new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }));
    };
    const nameInput = screen.getByDisplayValue('Junko Enoshima');
    dispatchPointer(nameInput, 'pointerdown', 200, 200);
    dispatchPointer(dialog, 'pointerup', 20, 20);
    fireEvent.click(dialog, { clientX: 20, clientY: 20 });
    expect(handleClose).not.toHaveBeenCalled();

    // True outside click (pointerdown + pointerup outside dialog rect) closes modal
    dispatchPointer(dialog, 'pointerdown', 20, 20);
    dispatchPointer(dialog, 'pointerup', 20, 20);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('stays open under React.StrictMode when async close event arrives after remount and closes on genuine native close', async () => {
    const origShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    const origClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
    const timers: ReturnType<typeof setTimeout>[] = [];

    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement) { this.setAttribute('open', ''); },
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      writable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
        const id = setTimeout(() => this.dispatchEvent(new Event('close')), 0);
        timers.push(id);
      },
    });

    try {
      const handleClose = vi.fn();
      render(
        <React.StrictMode>
          <EditProfileModal user={dummyUser} isOpen={true} onClose={handleClose} onUpdated={vi.fn()} />
        </React.StrictMode>
      );

      const dialog = document.querySelector('dialog.oomfy-edit-profile-dialog') as HTMLDialogElement;
      expect(dialog.open).toBe(true);

      await new Promise((r) => setTimeout(r, 20));
      expect(dialog.open).toBe(true);
      expect(handleClose).not.toHaveBeenCalled();

      // Genuine browser-initiated close (dialog.open is now false)
      dialog.removeAttribute('open');
      dialog.dispatchEvent(new Event('close'));
      expect(handleClose).toHaveBeenCalledTimes(1);
    } finally {
      timers.forEach((id) => clearTimeout(id));
      if (origShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', origShowModal);
      else delete (HTMLDialogElement.prototype as { showModal?: unknown }).showModal;
      if (origClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', origClose);
      else delete (HTMLDialogElement.prototype as { close?: unknown }).close;
    }
  });
});
