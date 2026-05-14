import { ChangeEvent, useRef, useState } from 'react';
import { BarberAvatar } from './BarberAvatar';
import { ImageCropDialog } from './ImageCropDialog';

const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxFileSize = 2 * 1024 * 1024;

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
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';

    if (!file) {
      return;
    }

    if (!acceptedTypes.includes(file.type)) {
      setError('Solo se permiten imágenes JPG, PNG o WEBP.');
      return;
    }

    if (file.size > maxFileSize) {
      setError('La imagen debe pesar menos de 2 MB.');
      return;
    }

    setError(null);
    setCropSource(URL.createObjectURL(file));
  }

  function handleCropConfirm(file: File, nextPreviewUrl: string) {
    setCropSource(null);
    onPhotoChange(file, nextPreviewUrl);
  }

  const displayedPhoto = previewUrl || currentPhotoUrl;

  return (
    <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <BarberAvatar nombre={nombre || 'Barbero'} apellido={apellido || 'Nuevo'} fotoUrl={displayedPhoto} size="lg" />
        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-700">Foto de perfil</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-2xl bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={() => inputRef.current?.click()} disabled={disabled}>
              {displayedPhoto ? 'Cambiar foto' : 'Subir foto'}
            </button>
            {displayedPhoto ? (
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={onRemove} disabled={disabled}>
                Quitar foto
              </button>
            ) : null}
          </div>
          <p className="text-xs text-stone-500">JPG, PNG o WEBP. Máximo 2 MB. El recorte se optimiza automáticamente.</p>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>
      </div>
      <input ref={inputRef} hidden type="file" accept={acceptedTypes.join(',')} onChange={handleFileSelected} />
      <ImageCropDialog open={Boolean(cropSource)} imageSrc={cropSource} onCancel={() => setCropSource(null)} onConfirm={handleCropConfirm} />
    </div>
  );
}