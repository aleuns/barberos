import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ApiErrorDescriptor } from '../lib/humanizeApiError';
import { useI18n } from '../shared/i18n/i18n';

type DismissibleErrorNoticeProps = {
  error: string | ApiErrorDescriptor;
  onDismiss: () => void;
};

export function DismissibleErrorNotice({ error, onDismiss }: DismissibleErrorNoticeProps) {
  const { t } = useI18n();
  const descriptor = typeof error === 'string' ? { message: error } : error;

  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p>{descriptor.message}</p>
          {descriptor.action?.type === 'link' ? (
            <Link to={descriptor.action.to} className="mt-3 inline-flex rounded-2xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700">
              {descriptor.action.label ?? t(descriptor.action.labelKey)}
            </Link>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-red-200 text-red-600"
          aria-label={t('common.actions.close')}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}