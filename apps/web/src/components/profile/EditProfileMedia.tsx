import React, { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { PROFILE_MEDIA_SPECS } from '@oomfy/shared';
import { resolveMediaUrl } from '../../utils/mediaUrl.js';
import { scheduleFileInputReset } from '../../utils/localImageFileHelper.js';
import { FixedFrameImageCropperModal } from '../common/FixedFrameImageCropperModal.js';

interface Props {
  username: string;
  bannerPreview: string | null;
  iconPreview: string | null;
  onBannerChange: (file: File) => void;
  onBannerRemove: () => void;
  onIconChange: (file: File) => void;
}

export const EditProfileMedia: React.FC<Props> = ({
  username, bannerPreview, iconPreview, onBannerChange, onBannerRemove, onIconChange,
}) => {
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const iconInputRef = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropTarget, setCropTarget] = useState<'banner' | 'icon' | null>(null);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [iconImgFailed, setIconImgFailed] = useState(false);

  const resolvedBanner = bannerPreview?.startsWith('blob:') ? bannerPreview : resolveMediaUrl(bannerPreview);
  const resolvedIcon = iconPreview?.startsWith('blob:') ? iconPreview : resolveMediaUrl(iconPreview);

  useEffect(() => { setBannerImgFailed(false); }, [resolvedBanner]);
  useEffect(() => { setIconImgFailed(false); }, [resolvedIcon]);

  const handleFileSelected = (file: File, target: 'banner' | 'icon') => {
    const isGif = file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');
    if (isGif) {
      if (target === 'banner') onBannerChange(file);
      else onIconChange(file);
      return;
    }
    setCropTarget(target);
    setCropFile(file);
  };

  const handleCropped = (cropped: File) => {
    if (cropTarget === 'banner') onBannerChange(cropped);
    else if (cropTarget === 'icon') onIconChange(cropped);
    setCropFile(null);
    setCropTarget(null);
  };

  return (
    <>
      <div className="relative w-full aspect-[3/1] bg-dark-border flex items-center justify-center overflow-hidden">
        {resolvedBanner && !bannerImgFailed ? (
          <img src={resolvedBanner} alt="Banner" onError={() => setBannerImgFailed(true)} style={{ imageRendering: 'auto' }} className="block w-full h-full object-cover" />
        ) : resolvedBanner ? (
          <span className="text-[11px] font-mono text-dark-muted px-2">Imagen lista para guardar</span>
        ) : null}
        <div className="absolute inset-0 bg-black/30 flex items-center justify-center gap-3">
          <button type="button" onClick={() => bannerInputRef.current?.click()} className="p-2 bg-black/60 hover:bg-black/80 border border-white/40 text-white" title="Cambiar banner">
            <Camera className="w-5 h-5" />
          </button>
          {bannerPreview && (
            <button type="button" onClick={onBannerRemove} className="p-2 bg-black/60 hover:bg-black/80 border border-white/40 text-white" title="Quitar banner">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        <input type="file" ref={bannerInputRef} className="hidden" accept="image/*" onClick={(e) => { e.currentTarget.value = ''; }} onChange={(e) => { const f = e.target.files?.[0]; scheduleFileInputReset(e.currentTarget); if (f) handleFileSelected(f, 'banner'); }} />
      </div>

      <div className="px-4 -mt-10 mb-4 relative z-10 flex">
        <div className="relative w-20 h-20 aspect-square flex-shrink-0 bg-dark-card border-2 border-dark-border overflow-hidden group">
          {resolvedIcon && !iconImgFailed ? (
            <img src={resolvedIcon} alt="Avatar" width={80} height={80} onError={() => setIconImgFailed(true)} style={{ imageRendering: 'auto' }} className="block w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-brand-400 font-bold text-xl bg-brand-950/40">
              {username.slice(0, 2).toUpperCase()}
            </div>
          )}
          <button type="button" onClick={() => iconInputRef.current?.click()} className="absolute inset-0 bg-black/50 flex items-center justify-center text-white opacity-80 hover:opacity-100" title="Cambiar avatar">
            <Camera className="w-5 h-5" />
          </button>
          <input type="file" ref={iconInputRef} className="hidden" accept="image/*" onClick={(e) => { e.currentTarget.value = ''; }} onChange={(e) => { const f = e.target.files?.[0]; scheduleFileInputReset(e.currentTarget); if (f) handleFileSelected(f, 'icon'); }} />
        </div>
      </div>

      {cropTarget && (
        <FixedFrameImageCropperModal
          key={cropTarget}
          file={cropFile}
          isOpen={cropFile !== null}
          aspectRatio={cropTarget === 'banner' ? PROFILE_MEDIA_SPECS.BANNER.ASPECT_RATIO : PROFILE_MEDIA_SPECS.AVATAR.ASPECT_RATIO}
          aspectLabel={cropTarget === 'banner' ? PROFILE_MEDIA_SPECS.BANNER.ASPECT_LABEL : PROFILE_MEDIA_SPECS.AVATAR.ASPECT_LABEL}
          maxOutputWidth={cropTarget === 'banner' ? PROFILE_MEDIA_SPECS.BANNER.OUTPUT_WIDTH : PROFILE_MEDIA_SPECS.AVATAR.OUTPUT_WIDTH}
          maxOutputHeight={cropTarget === 'banner' ? PROFILE_MEDIA_SPECS.BANNER.OUTPUT_HEIGHT : PROFILE_MEDIA_SPECS.AVATAR.OUTPUT_HEIGHT}
          title={cropTarget === 'banner' ? 'Recortar banner' : 'Recortar avatar'}
          onCrop={handleCropped}
          onClose={() => { setCropFile(null); setCropTarget(null); }}
        />
      )}
    </>
  );
};
