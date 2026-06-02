import type { ReactNode } from 'react';

type FieldMessageTone = 'muted' | 'info' | 'success' | 'warning' | 'error' | 'helper' | 'empty';

type FieldMessageProps = {
  children: ReactNode;
  tone?: FieldMessageTone;
  id?: string;
  className?: string;
};

const toneClassName: Record<FieldMessageTone, string> = {
  muted: 'text-stone-500',
  info: 'text-copper',
  helper: 'text-stone-500',
  empty: 'text-stone-600',
  error: 'text-red-700',
  success: 'text-emerald-700',
  warning: 'text-amber-800',
};

export function FieldMessage({ children, tone = 'muted', id, className = '' }: FieldMessageProps) {
  return (
    <p id={id} role={tone === 'error' ? 'alert' : undefined} className={`text-xs leading-5 ${toneClassName[tone]} ${className}`.trim()}>
      {children}
    </p>
  );
}
