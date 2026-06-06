import { ProfilePhotoUploader } from '../../../components/ProfilePhotoUploader';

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
    <ProfilePhotoUploader
      nombre={nombre}
      apellido={apellido}
      currentPhotoUrl={currentPhotoUrl}
      previewUrl={previewUrl}
      onPhotoChange={onPhotoChange}
      onRemove={onRemove}
      disabled={disabled}
      fileNameBase="barbero"
    />
  );
}