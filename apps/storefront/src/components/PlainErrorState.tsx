'use client';

import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatReference, LazyCopyId, type CopyLabels } from '@hakorem/ui';
import { CART_BUTTON_CLASSES } from './plainClasses';

/**
 * `ErrorState` as the root error boundary draws it, in plain classes (F13). The boundary loads with every
 * page, and `ErrorState` and `Button` brought `cn` and tailwind-merge into every page's first load with it,
 * as the header's controls did before F10m (the owner, 2026-11-18). `PlainErrorState.test.tsx` fails if this
 * markup ever differs from `ErrorState`'s with the same words.
 */
export function PlainErrorState({
  title,
  description,
  reference,
  referenceLabel,
  referenceCopy,
  retry,
  onRetry,
}: {
  title: string;
  description: string;
  reference?: string;
  referenceLabel: string;
  referenceCopy: CopyLabels;
  retry: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      data-slot="error-state"
      className="mx-auto flex max-w-md flex-col items-center gap-2 text-center py-10"
    >
      <TriangleAlert aria-hidden="true" focusable="false" className="size-7 stroke-critical" />
      <p className="text-base font-semibold text-balance text-fg">{title}</p>
      <p className="text-sm text-balance text-fg-muted">{description}</p>
      {reference === undefined || reference.trim() === '' ? null : (
        <p className="text-xs text-fg-muted">
          {referenceLabel}{' '}
          <LazyCopyId
            value={reference}
            shown={formatReference(reference)}
            copyLabel={referenceCopy.copy}
            copiedLabel={referenceCopy.copied}
            failedLabel={referenceCopy.failed}
          />
        </p>
      )}
      <div className="mt-2">
        <RetryButton label={retry} onClick={onRetry} />
      </div>
    </div>
  );
}

/** `Button`'s primary, medium look, as `buttonVariants()` gives it. */
export function RetryButton({ label, onClick }: { label: string; onClick: () => void }): ReactNode {
  return (
    <button type="button" className={CART_BUTTON_CLASSES} onClick={onClick}>
      <span className="inline-flex items-center gap-[inherit]">{label}</span>
    </button>
  );
}
