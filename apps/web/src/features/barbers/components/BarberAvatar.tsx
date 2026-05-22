import { resolveAssetUrl } from '../../../lib/api';

type BarberAvatarProps = {
  nombre: string;
  apellido: string;
  fotoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
};

const sizeClasses = {
  sm: 'h-10 w-10 text-sm',
  md: 'h-14 w-14 text-base',
  lg: 'h-20 w-20 text-xl',
  xl: 'h-32 w-32 text-3xl',
};

export function BarberAvatar({ nombre, apellido, fotoUrl, size = 'md', className = '' }: BarberAvatarProps) {
  const src = resolveAssetUrl(fotoUrl);
  const initials = `${nombre?.[0] ?? ''}${apellido?.[0] ?? ''}`.toUpperCase() || 'BR';

  if (src) {
    return (
      <img
        src={src}
        alt={`${nombre} ${apellido}`}
        className={`rounded-full border border-stone-200 bg-stone-100 object-cover ${sizeClasses[size]} ${className}`}
      />
    );
  }

  return (
    <div className={`grid place-items-center rounded-full border border-stone-200 bg-sand font-semibold text-copper ${sizeClasses[size]} ${className}`}>
      {initials}
    </div>
  );
}