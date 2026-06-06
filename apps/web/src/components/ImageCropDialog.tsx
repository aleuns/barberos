import { useCallback, useEffect, useState } from 'react';
import Cropper, { Area } from 'react-easy-crop';

type ImageCropDialogProps = {
  open: boolean;
  imageSrc: string | null;
  onCancel: () => void;
  onConfirm: (file: File, previewUrl: string) => void;
  aspect?: number;
  cropShape?: 'round' | 'rect';
  title?: string;
  description?: string;
  fileNameBase?: string;
};

async function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

async function createCroppedFile(imageSrc: string, crop: Area, options?: { aspect?: number; fileNameBase?: string }) {
  const image = await loadImage(imageSrc);
  const canvas = document.createElement('canvas');
  const aspect = options?.aspect ?? 1;
  const maxWidth = aspect >= 1 ? 1200 : 960;
  const width = maxWidth;
  const height = Math.round(width / aspect);
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('No se pudo preparar el recorte');
  }

  context.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (!value) {
        reject(new Error('No se pudo generar la imagen recortada'));
        return;
      }
      resolve(value);
    }, 'image/webp', 0.92);
  });

  const file = new File([blob], `${options?.fileNameBase ?? 'image'}-${Date.now()}.webp`, { type: 'image/webp' });
  return {
    file,
    previewUrl: URL.createObjectURL(blob),
  };
}

export function ImageCropDialog({ open, imageSrc, onCancel, onConfirm, aspect = 1, cropShape = 'round', title, description, fileNameBase }: ImageCropDialogProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1.2);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setCrop({ x: 0, y: 0 });
      setZoom(1.2);
      setCroppedAreaPixels(null);
      setSubmitting(false);
    }
  }, [open]);

  const handleCropComplete = useCallback((_: Area, croppedPixels: Area) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  async function handleConfirm() {
    if (!imageSrc || !croppedAreaPixels) {
      return;
    }

    setSubmitting(true);
    try {
      const cropped = await createCroppedFile(imageSrc, croppedAreaPixels, { aspect, fileNameBase });
      onConfirm(cropped.file, cropped.previewUrl);
    } finally {
      setSubmitting(false);
    }
  }

  if (!open || !imageSrc) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-full max-w-3xl rounded-[2rem] bg-white shadow-2xl">
        <div className="border-b border-stone-200 px-6 py-4">
          <p className="text-sm uppercase tracking-[0.18em] text-copper">Recortar foto</p>
          <h2 className="font-display text-3xl text-ink">{title ?? 'Ajustá cabeza y torso'}</h2>
        </div>
        <div className="grid gap-6 p-6 lg:grid-cols-[1fr,280px]">
          <div className="relative h-[380px] overflow-hidden rounded-[1.75rem] bg-stone-950">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              cropShape={cropShape}
              showGrid={false}
              objectFit="cover"
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={handleCropComplete}
            />
          </div>
          <div className="space-y-4">
            <div className="rounded-[1.5rem] border border-stone-200 bg-stone-50 p-4 text-sm text-stone-600">
              {description ?? 'Priorizá hombros, cuello y rostro. El recorte final se optimiza para avatar y columnas de agenda.'}
            </div>
            <label className="block text-sm font-medium text-stone-700">
              Zoom
              <input className="mt-3 w-full accent-copper" type="range" min={1} max={3} step={0.05} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
            </label>
            <div className="flex gap-3 pt-4">
              <button type="button" className="flex-1 rounded-2xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700" onClick={onCancel}>
                Cancelar
              </button>
              <button type="button" className="flex-1 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white disabled:opacity-60" onClick={() => void handleConfirm()} disabled={submitting}>
                {submitting ? 'Procesando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}