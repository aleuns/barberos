import { ChangeEvent, ReactNode, useRef, useState } from 'react';
import { ImageCropDialog } from '../features/barbers/components/ImageCropDialog';

const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxFileSize = 2 * 1024 * 1024;

type ImageUploadCardProps = {
  title: string;
  helperText: string;
  preview: ReactNode;
  currentImageUrl?: string | null;
  previewUrl?: string | null;
  onImageChange: (file: File | null, previewUrl: string | null) => void;
  onRemove: () => void;
  disabled?: boolean;
  aspect?: number;
  cropShape?: 'round' | 'rect';
  cropTitle?: string;
  cropDescription?: string;
  fileNameBase?: string;
};

export function ImageUploadCard({
  title,
  helperText,
  preview,
  currentImageUrl,
  previewUrl,
  onImageChange,
  onRemove,
  disabled,
  aspect = 1,
  cropShape = 'round',
  cropTitle,
  cropDescription,
  fileNameBase,
}: ImageUploadCardProps) {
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
    onImageChange(file, nextPreviewUrl);
  }

  const displayedPhoto = previewUrl || currentImageUrl;

  return (
    <div className="rounded-[1.75rem] border border-stone-200 bg-stone-50 p-5">
      <div className="flex flex-col gap-4">
        <div>{preview}</div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-700">{title}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-2xl bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" onClick={() => inputRef.current?.click()} disabled={disabled}>
              {displayedPhoto ? 'Cambiar imagen' : 'Subir imagen'}
            </button>
            {displayedPhoto ? (
              <button type="button" className="rounded-2xl border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 disabled:opacity-60" onClick={onRemove} disabled={disabled}>
                Quitar imagen
              </button>
            ) : null}
          </div>
          <p className="text-xs text-stone-500">{helperText}</p>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>
      </div>
      <input ref={inputRef} hidden type="file" accept={acceptedTypes.join(',')} onChange={handleFileSelected} />
      <ImageCropDialog
        open={Boolean(cropSource)}
        imageSrc={cropSource}
        onCancel={() => setCropSource(null)}
        onConfirm={handleCropConfirm}
        aspect={aspect}
        cropShape={cropShape}
        title={cropTitle}
        description={cropDescription}
        fileNameBase={fileNameBase}
      />
    </div>
  );
}
