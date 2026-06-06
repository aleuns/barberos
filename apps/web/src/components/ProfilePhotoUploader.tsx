import { BarberAvatar } from '../features/barbers/components/BarberAvatar';
import { ImageUploadCard } from './ImageUploadCard';

type ProfilePhotoUploaderProps = {
  nombre: string;
  apellido: string;
  currentPhotoUrl?: string | null;
  previewUrl?: string | null;
  onPhotoChange: (file: File | null, previewUrl: string | null) => void;
  onRemove: () => void;
  disabled?: boolean;
  title?: string;
  helperText?: string;
  cropTitle?: string;
  cropDescription?: string;
  fileNameBase?: string;
};

export function ProfilePhotoUploader({
  nombre,
  apellido,
  currentPhotoUrl,
  previewUrl,
  onPhotoChange,
  onRemove,
  disabled,
  title = 'Foto de perfil',
  helperText = 'JPG, PNG o WEBP. Máximo 2 MB. El recorte se optimiza automáticamente.',
  cropTitle = 'Ajustá cabeza y torso',
  cropDescription = 'Priorizá hombros, cuello y rostro. El recorte final se optimiza para avatar y columnas de agenda.',
  fileNameBase = 'perfil',
}: ProfilePhotoUploaderProps) {
  return (
    <ImageUploadCard
      title={title}
      helperText={helperText}
      preview={<BarberAvatar nombre={nombre || 'Profesional'} apellido={apellido || ''} fotoUrl={previewUrl || currentPhotoUrl} size="lg" />}
      currentImageUrl={currentPhotoUrl}
      previewUrl={previewUrl}
      onImageChange={onPhotoChange}
      onRemove={onRemove}
      disabled={disabled}
      aspect={1}
      cropShape="round"
      cropTitle={cropTitle}
      cropDescription={cropDescription}
      fileNameBase={fileNameBase}
    />
  );
}