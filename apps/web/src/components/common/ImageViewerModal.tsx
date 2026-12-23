import React from 'react';
import { useInterfaceMode } from '../../interfaces/core/InterfaceModeContext.js';
import { DesktopMediaViewer } from '../../interfaces/desktop/components/DesktopMediaViewer.js';
import { MobileMediaViewer } from '../../interfaces/mobile/components/MobileMediaViewer.js';
import {
  ImageViewerModalProps,
  normalizeViewerItems,
} from '../../interfaces/shared/mediaViewerTypes.js';

export type { ViewerMediaItem, ImageViewerModalProps } from '../../interfaces/shared/mediaViewerTypes.js';

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({
  items,
  initialIndex = 0,
  imageUrl,
  onClose,
}) => {
  const { isMobile } = useInterfaceMode();
  const normalized = normalizeViewerItems({ items, imageUrl, initialIndex });

  if (normalized.items.length === 0) return null;

  return isMobile ? (
    <MobileMediaViewer
      items={normalized.items}
      initialIndex={normalized.initialIndex}
      onClose={onClose}
    />
  ) : (
    <DesktopMediaViewer
      items={normalized.items}
      initialIndex={normalized.initialIndex}
      onClose={onClose}
    />
  );
};
