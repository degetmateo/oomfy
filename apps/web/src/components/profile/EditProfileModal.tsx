import React, { useContext, useState, useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import { QueryClientContext } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { LIMITS, PublicUser } from '@oomfy/shared';
import { PixelField } from '../common/PixelField.js';
import { useDialogStore } from '../../stores/dialogStore.js';
import { EditProfileMedia } from './EditProfileMedia.js';
import { detachFileBuffer, PRONOUN_SUGGESTIONS } from './editProfileHelpers.js';
import { ProfileController, ProfileEditDraft } from '../../controllers/ProfileController.js';
import { useDarkOverlayChrome } from '../../hooks/useDarkOverlayChrome.js';
import { useNativeModalDialog } from '../../interfaces/shared/useNativeModalDialog.js';

interface Props { user: PublicUser; isOpen: boolean; onClose: () => void; onUpdated: (user: PublicUser) => void; }

export const EditProfileModal: React.FC<Props> = ({ user, isOpen, onClose, onUpdated }) => {
  const queryClient = useContext(QueryClientContext);
  const dialog = useDialogStore();
  const titleId = useId();
  const pronounsListId = useId();
  const [draft, setDraft] = useState<ProfileEditDraft>(() => ProfileController.createDraft(user));
  const [isSaving, setIsSaving] = useState(false);
  const wasOpenRef = useRef(false);
  const dialogRef = useNativeModalDialog(isOpen, onClose, { lightDismiss: true });
  useDarkOverlayChrome(isOpen, { mode: 'scrim', opacity: 0.75 });

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) setDraft(ProfileController.createDraft(user));
    wasOpenRef.current = isOpen;
  }, [isOpen, user]);

  if (!isOpen) return null;

  const setBanner = (file: File) => {
    const preview = URL.createObjectURL(file);
    setDraft((prev) => {
      if (prev.bannerPreview?.startsWith('blob:')) URL.revokeObjectURL(prev.bannerPreview);
      return { ...prev, bannerFile: file, bannerPreview: preview, bannerAction: 'update' };
    });
    detachFileBuffer(file, (cloned) => setDraft((p) => (p.bannerFile === file ? { ...p, bannerFile: cloned } : p)));
  };
  const removeBanner = () => setDraft((prev) => {
    if (prev.bannerPreview?.startsWith('blob:')) URL.revokeObjectURL(prev.bannerPreview);
    return { ...prev, bannerFile: null, bannerPreview: null, bannerAction: 'delete' };
  });
  const setIcon = (file: File) => {
    const preview = URL.createObjectURL(file);
    setDraft((prev) => {
      if (prev.iconPreview?.startsWith('blob:')) URL.revokeObjectURL(prev.iconPreview);
      return { ...prev, iconFile: file, iconPreview: preview, iconAction: 'update' };
    });
    detachFileBuffer(file, (cloned) => setDraft((p) => (p.iconFile === file ? { ...p, iconFile: cloned } : p)));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updated = await ProfileController.saveProfileDraft(user, draft, queryClient);
      onUpdated(updated);
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error && err.message ? err.message : 'Error al guardar los cambios del perfil.';
      dialog.alert(message, 'Error');
    } finally { setIsSaving(false); }
  };

  const modal = (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      data-no-card-nav="true"
      data-no-swipe="true"
      onClick={(e) => e.stopPropagation()}
      className="oomfy-edit-profile-dialog m-auto w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] p-0 bg-dark-card text-dark-text border-2 border-dark-border shadow-pixel overflow-hidden font-mono"
    >
      <div className="flex-shrink-0 flex items-center justify-between p-3 border-b-2 border-dark-border bg-dark-bg">
        <button type="button" onClick={onClose} aria-label="Cerrar" className="min-w-[44px] min-h-[44px] -my-2 -ml-2 flex items-center justify-center hover:bg-dark-border border border-transparent hover:border-dark-muted">
          <X className="w-5 h-5 text-white" aria-hidden="true" />
        </button>
        <h1 id={titleId} className="font-bold text-white tracking-wider text-sm">Editar perfil</h1>
        <button type="button" onClick={handleSave} disabled={isSaving} className="min-h-[44px] px-4 py-1 text-xs font-bold text-brand-400 hover:text-white bg-dark-bg border border-brand-500 hover:bg-brand-600 transition-colors pixel-button disabled:opacity-50">
          {isSaving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <EditProfileMedia username={user.username} bannerPreview={draft.bannerPreview} iconPreview={draft.iconPreview} onBannerChange={setBanner} onBannerRemove={removeBanner} onIconChange={setIcon} />
        <div className="p-4 space-y-3">
          <PixelField label="Nombre" name="name" value={draft.name} onChange={(v) => setDraft((p) => ({ ...p, name: v }))} maxLength={LIMITS.NAME_MAX} />
          <PixelField label="Pronombres" name="pronouns" list={pronounsListId} value={draft.pronouns} onChange={(v) => setDraft((p) => ({ ...p, pronouns: v }))} maxLength={LIMITS.PRONOUNS_MAX} placeholder="ej. he/him, she/her, they/them" autoCapitalize="none" spellCheck={false} />
          <datalist id={pronounsListId}>{PRONOUN_SUGGESTIONS.map((item) => <option key={item} value={item} />)}</datalist>
          <PixelField label="Biografía" name="bio" value={draft.bio} onChange={(v) => setDraft((p) => ({ ...p, bio: v }))} maxLength={LIMITS.BIO_MAX} isTextarea />
          <PixelField label="Ubicación" name="location" value={draft.location} onChange={(v) => setDraft((p) => ({ ...p, location: v }))} maxLength={LIMITS.LOCATION_MAX} />
          <PixelField label="Sitio web" name="link" value={draft.link} onChange={(v) => setDraft((p) => ({ ...p, link: v }))} maxLength={LIMITS.LINK_MAX} placeholder="ej. tusitio.com o https://tusitio.com" inputMode="url" autoCapitalize="none" spellCheck={false} />
        </div>
      </div>
    </dialog>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
