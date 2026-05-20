import { BarberAvatar } from './BarberAvatar';
import { ImageUploadCard } from '../../../components/ImageUploadCard';

type BarberPhotoUploaderProps = {
  nombre: string;
  apellido: string;
  currentPhotoUrl?: string | null;
  previewUrl?: string | null;
  onPhotoChange: (file: File | null, previewUrl: string | null) => void;
  onRemove: () => void;
  disabled?: boolean;
};

export function BarberPhotoUploader({ nombre, apellido, currentPhotoUrl, previewUrl, onPhotoChange, onRemove, disabled }: BarberPhotoUploaderProps) {
  return (
    <ImageUploadCard
      title="Foto de perfil"
      helperText="JPG, PNG o WEBP. Máximo 2 MB. El recorte se optimiza automáticamente."
      preview={<BarberAvatar nombre={nombre || 'Barbero'} apellido={apellido || 'Nuevo'} fotoUrl={previewUrl || currentPhotoUrl} size="lg" />}
      currentImageUrl={currentPhotoUrl}
      previewUrl={previewUrl}
      onImageChange={onPhotoChange}
      onRemove={onRemove}
      disabled={disabled}
      aspect={1}
      cropShape="round"
      cropTitle="Ajustá cabeza y torso"
      cropDescription="Priorizá hombros, cuello y rostro. El recorte final se optimiza para avatar y columnas de agenda."
      fileNameBase="barbero"
    />
  );
}