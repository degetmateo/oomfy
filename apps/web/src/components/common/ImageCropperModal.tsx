import React from 'react';
import { useInterfaceMode } from '../../interfaces/core/InterfaceModeContext.js';
import { DesktopImageCropper } from '../../interfaces/desktop/components/DesktopImageCropper.js';
import { MobileImageCropper } from '../../interfaces/mobile/components/MobileImageCropper.js';
import type { ImageCropperModalProps } from '../../interfaces/shared/imageCropperTypes.js';

export type { ImageCropperModalProps } from '../../interfaces/shared/imageCropperTypes.js';

export const ImageCropperModal: React.FC<ImageCropperModalProps> = (props) => {
  const { isMobile } = useInterfaceMode();
  if (!props.isOpen || !props.file) return null;
  return isMobile ? <MobileImageCropper {...props} /> : <DesktopImageCropper {...props} />;
};
