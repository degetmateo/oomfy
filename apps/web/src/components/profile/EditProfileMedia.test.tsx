import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/react';
import { EditProfileMedia } from './EditProfileMedia.js';

describe('EditProfileMedia Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-profile-media');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  it('renders banner preview with standardized 3:1 aspect ratio', () => {
    const { container } = render(
      <EditProfileMedia
        username="oomfy"
        bannerPreview={null}
        iconPreview={null}
        onBannerChange={vi.fn()}
        onBannerRemove={vi.fn()}
        onIconChange={vi.fn()}
      />
    );
    const bannerBox = container.querySelector('.aspect-\\[3\\/1\\]');
    expect(bannerBox).toBeInTheDocument();
  });

  it('directly calls onBannerChange and onIconChange when selecting a GIF file', () => {
    const onBannerChange = vi.fn();
    const onBannerRemove = vi.fn();
    const onIconChange = vi.fn();

    const { container } = render(
      <EditProfileMedia
        username="oomfy"
        bannerPreview={null}
        iconPreview={null}
        onBannerChange={onBannerChange}
        onBannerRemove={onBannerRemove}
        onIconChange={onIconChange}
      />
    );

    const inputs = container.querySelectorAll('input[type="file"]');
    const gifFile = new File(['gif data'], 'avatar.gif', { type: 'image/gif' });
    fireEvent.change(inputs[0], { target: { files: [gifFile] } });
    expect(onBannerChange).toHaveBeenCalledWith(gifFile);

    fireEvent.change(inputs[1], { target: { files: [gifFile] } });
    expect(onIconChange).toHaveBeenCalledWith(gifFile);
  });

  it('opens FixedFrameImageCropperModal locked to 1:1 for avatar and 3:1 for banner without aspect switchers', async () => {
    const { container } = render(
      <EditProfileMedia
        username="oomfy"
        bannerPreview={null}
        iconPreview={null}
        onBannerChange={vi.fn()}
        onBannerRemove={vi.fn()}
        onIconChange={vi.fn()}
      />
    );
    const inputs = container.querySelectorAll('input[type="file"]');
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const avatarPng = new File([pngBytes], 'avatar.png', { type: 'image/png' });
    const bannerPng = new File([pngBytes], 'banner.png', { type: 'image/png' });

    fireEvent.change(inputs[1], { target: { files: [avatarPng] } });
    const avatarDialog = await screen.findByRole('heading', { level: 1, name: 'Recortar avatar' });
    expect(avatarDialog.closest('dialog')?.getAttribute('data-cropper-mode')).toBe('fixed-frame');
    expect(await screen.findByText('1:1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Libre' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));

    fireEvent.change(inputs[0], { target: { files: [bannerPng] } });
    const bannerDialog = await screen.findByRole('heading', { level: 1, name: 'Recortar banner' });
    expect(bannerDialog.closest('dialog')?.getAttribute('data-cropper-mode')).toBe('fixed-frame');
    expect(await screen.findByText('3:1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '16:9' })).toBeNull();
  });
});
