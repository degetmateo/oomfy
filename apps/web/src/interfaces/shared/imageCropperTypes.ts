export interface ImageCropperModalProps {
  file: File | null;
  isOpen: boolean;
  onClose: () => void;
  onCrop: (croppedFile: File) => void;
  aspectRatio?: number | 'free';
  title?: string;
  allowAspectChange?: boolean;
}
