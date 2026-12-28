export interface FixedFrameCropperModalProps {
  file: File | null;
  isOpen: boolean;
  onClose: () => void;
  onCrop: (croppedFile: File) => void;
  aspectRatio: number;
  aspectLabel: string;
  maxOutputWidth: number;
  maxOutputHeight: number;
  title?: string;
}
