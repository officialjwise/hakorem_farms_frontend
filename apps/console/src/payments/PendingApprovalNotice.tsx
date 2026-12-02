import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { components } from '@hakorem/api-client';
import { Alert, MoneyDisplay } from '@hakorem/ui';
import { useAuth } from '../auth/AuthProvider';
import { When } from '../iam/presentation';

type PendingApproval = components['schemas']['PendingApproval'];

/** The words for what the request does once approved, as the notice's title. */
const TITLE: Record<PendingApproval['action'], string> = {
  CONFIRM_RECEIVED: 'breaks.waiting.verify',
  RESOLVE: 'breaks.waiting.resolve',
  HOLD_IN_SUSPENSE: 'breaks.waiting.suspense',
  REVERSE_NOT_RECEIVED: 'breaks.waiting.reverse',
  REVERSE_OTHER: 'breaks.waiting.reverseOther',
};

/**
 * Whether a waiting request stops another being asked: a `PENDING` one does, and the server would refuse
 * a second (`REVERSAL_PENDING`, `RESOLUTION_PENDING`). An `EXPIRED` one does not: it can be asked again.
 */
export function blocksAsking(pending: PendingApproval | null): boolean {
  return pending !== null && pending.status === 'PENDING';
}

/**
 * The approval waiting on a payment or a payment check (CR-067, 2.59.0), read from the record itself, so
 * it is there after a reload: what was asked, by whom and when, the amount, which roles may decide it
 * (never the person who asked, and no names), when it expires, and a link to the request for a reader who
 * may open approvals. Nothing here is worked out: every figure and name is the API's.
 */
export function PendingApprovalNotice({ pending }: { pending: PendingApproval | null }) {
  const { t } = useTranslation(['billing', 'common']);
  const auth = useAuth();
  if (pending === null) return null;
  const expired = pending.status === 'EXPIRED';
  const roles = pending.waitsOn.roleCodes.map((code) =>
    t(`pending.role.${code}` as 'pending.role.OWNER', { defaultValue: code }),
  );
  return (
    <Alert
      severity="warning"
      title={
        expired ? t('pending.expiredTitle') : t(TITLE[pending.action] as 'breaks.waiting.verify')
      }
    >
      <div className="grid gap-1" data-slot="pending-approval">
        <p>{pending.summary}</p>
        {pending.amountPesewas === null ? null : (
          <p>
            <span className="text-fg-muted">{t('pending.amount')}: </span>
            <MoneyDisplay pesewas={pending.amountPesewas} strong />
          </p>
        )}
        <p>
          {t('pending.askedBy', { name: pending.requestedBy.displayName })}{' '}
          <When instant={pending.requestedAt} />
        </p>
        {expired ? (
          <p>{t('pending.expiredBody')}</p>
        ) : (
          <>
            <p>
              {roles.length === 0
                ? t('pending.nobody')
                : t('pending.waitsOn', { roles: roles.join(t('pending.or')) })}
            </p>
            {pending.expiresAt === null ? null : (
              <p>
                {t('pending.expires')} <When instant={pending.expiresAt} />
              </p>
            )}
            <p>{t('pending.nothingYet')}</p>
          </>
        )}
        {auth.can('iam.approval.read') ? (
          <Link
            to={`/approvals/${pending.approvalRequestId}`}
            className="text-accent-text underline"
          >
            {t('breaks.waiting.open')}
          </Link>
        ) : null}
      </div>
    </Alert>
  );
}
