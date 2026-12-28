import React from 'react';
import { useInterfaceMode } from '../../interfaces/core/InterfaceModeContext.js';
import { DesktopFixedFrameCropper } from '../../interfaces/desktop/components/DesktopFixedFrameCropper.js';
import { MobileFixedFrameCropper } from '../../interfaces/mobile/components/MobileFixedFrameCropper.js';
import type { FixedFrameCropperModalProps } from '../../interfaces/shared/fixedFrameCropperTypes.js';

export type { FixedFrameCropperModalProps } from '../../interfaces/shared/fixedFrameCropperTypes.js';

export const FixedFrameImageCropperModal: React.FC<FixedFrameCropperModalProps> = (props) => {
  const { isMobile } = useInterfaceMode();
  if (!props.isOpen || !props.file) return null;
  return isMobile ? <MobileFixedFrameCropper {...props} /> : <DesktopFixedFrameCropper {...props} />;
};
