import { Banknote, CircleCheck, ShieldAlert, Undo2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import type { components } from '@hakorem/api-client';
import {
  Alert,
  Button,
  Card,
  CardBody,
  EmptyState,
  FilterMenu,
  IconChip,
  MoneyDisplay,
  MutationFailure,
  NOT_APPLICABLE,
  QueryBoundary,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
  useTableView,
  type BadgeTone,
} from '@hakorem/ui';
import { useAuth } from '../auth/AuthProvider';
import { shownFailure } from '../auth/StepUp';
import { BranchScopeNote } from '../branch/BranchScopeNote';
import { useBranchScope } from '../branch/branchScope';
import { useApiMutation, useApiQuery } from '../data/api';
import { When } from '../iam/presentation';
import { lookup } from '../lib/lookup';
import { useIntentKey } from '../lib/queries';
import { ReasonDialog } from '../lib/ReasonDialog';
import { PageHeader } from '../lib/ScreenHeader';
import { useStateLabels } from '../lib/states';
import { PendingApprovalNotice, blocksAsking } from './PendingApprovalNotice';
import { TableCard } from '../lib/TableCard';
import { useCursorPages } from '../lib/useCursorPages';
import { ANY, FilterSelect, countSet, param } from '../stock/filters';

type S = components['schemas'];
type Break = S['ReconciliationBreak'];
type BreakKind = Break['kind'];
type Payment = S['Payment'];
type Posting = NonNullable<S['BreakResolve']['posting']>;

/** Every kind the contract lists for a break, in its order, for the filter. */
export const BREAK_KINDS = [
  'UNMATCHED_PAYMENT',
  'UNVERIFIED_PAYMENT',
  'SETTLEMENT_AMOUNT_DIFFERS',
  'SETTLEMENT_NOT_FOUND',
  'BANK_LINE_UNMATCHED',
  'LEDGER_CASH_DIFFERS',
  'REFUND_FAILED',
  'PROVIDER_AMOUNT_DIFFERS',
  'PROVIDER_REFERENCE_UNKNOWN',
  'PROVIDER_PAYMENT_MISSING',
  'PROVIDER_PAID_AFTER_FAILURE',
  'PROVIDER_DISPUTE_OPENED',
  'WEBHOOK_UNKNOWN_ORDER',
] as const satisfies readonly BreakKind[];

/** The kinds whose unmatched money may be held in suspense (`UNIDENTIFIED_RECEIPT`), as `BreakResolve` says. */
const SUSPENSE_KINDS: readonly BreakKind[] = ['SETTLEMENT_NOT_FOUND', 'BANK_LINE_UNMATCHED'];

const PAYMENT_TONE: Record<Payment['status'], BadgeTone> = {
  PENDING: 'warning',
  CLEARED: 'good',
  FAILED: 'critical',
  REVERSED: 'slate',
};

/** A kind's words; one the contract adds later shows its code. */
function useBreakKind() {
  const { t } = useTranslation('billing');
  return (kind: string) =>
    t(`breaks.kind.${kind}` as 'breaks.kind.UNVERIFIED_PAYMENT', { defaultValue: kind });
}

function BreakStatusBadge({ status }: { status: Break['status'] }) {
  const { t } = useTranslation('billing');
  return status === 'OPEN' ? (
    <StatusBadge tone="warning" icon={ShieldAlert} label={t('breaks.status.OPEN')} />
  ) : (
    <StatusBadge tone="good" icon={CircleCheck} label={t('breaks.status.RESOLVED')} />
  );
}

function PaymentStatusBadge({ status }: { status: Payment['status'] }) {
  const { t } = useTranslation('billing');
  return (
    <StatusBadge
      tone={lookup(PAYMENT_TONE, status, 'info')}
      label={t(`customerPayment.status.${status}` as 'customerPayment.status.PENDING', {
        defaultValue: status,
      })}
    />
  );
}

/**
 * The payment checks (`listReconciliationBreaks`, FR-PAY-017): the money the farm's records and the
 * provider's or the bank's disagree on, open ones first by default, newest first. Every amount is the API's.
 */
export function ReconciliationBreaksScreen() {
  const { t } = useTranslation(['billing', 'common']);
  const kindName = useBreakKind();
  const pages = useCursorPages();
  const [status, setStatus] = useState<typeof ANY | Break['status']>('OPEN');
  const [kind, setKind] = useState<string>(ANY);
  const list = useApiQuery('listReconciliationBreaks', {
    query: {
      ...(status === ANY ? {} : { status }),
      ...param('kind', kind),
      ...(pages.cursor === undefined ? {} : { cursor: pages.cursor }),
    },
  });
  const labels = useStateLabels({
    loading: t('breaks.loading'),
    emptyTitle: status === 'OPEN' ? t('breaks.emptyOpen') : t('breaks.empty'),
    emptyDescription: t('breaks.emptyBody'),
    errorTitle: t('breaks.error'),
    deniedTitle: t('breaks.denied'),
  });
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    pages.reset();
  };
  const view = useTableView<Break>([
    {
      id: 'check',
      rowHeader: true,
      head: t('breaks.columns.check'),
      sortValue: (b) => b.kind,
      cell: (b) => (
        <span className="flex items-center gap-3">
          <IconChip icon={ShieldAlert} tone="accent" size="sm" />
          <span className="grid min-w-0">
            <Link to={`/reconciliation/${b.id}`} className="text-accent-text underline">
              {kindName(b.kind)}
            </Link>
            <span className="text-control-sm font-normal text-fg-muted">{b.summary}</span>
          </span>
        </span>
      ),
    },
    {
      id: 'status',
      head: t('breaks.columns.status'),
      sortValue: (b) => b.status,
      cell: (b) => <BreakStatusBadge status={b.status} />,
    },
    {
      id: 'raised',
      head: t('breaks.columns.raised'),
      sortValue: (b) => b.raisedAt,
      cell: (b) => <When instant={b.raisedAt} />,
    },
    {
      id: 'amount',
      head: t('breaks.columns.amount'),
      numeric: true,
      // The API's integer pesewas, compared, never added.
      sortValue: (b) => b.amountPesewas,
      cell: (b) =>
        b.amountPesewas === null ? (
          <span className="text-fg-muted">{t('breaks.noAmount')}</span>
        ) : (
          <MoneyDisplay pesewas={b.amountPesewas} />
        ),
    },
  ]);
  return (
    <section aria-labelledby="breaks-title" className="grid gap-4">
      <PageHeader
        title={t('breaks.title')}
        titleId="breaks-title"
        description={
          <span className="grid gap-1">
            <span>{t('breaks.description')}</span>
            <BranchScopeNote />
          </span>
        }
      />
      <TableCard
        view={view}
        query={list}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('breaks.title')}
        exportName={t('breaks.title')}
        pages={{ state: pages, info: (page) => page.page, label: t('breaks.pages') }}
        toolbar={
          <FilterMenu
            label={t('common:table.filter')}
            active={countSet(status, kind)}
            reset={{
              label: t('common:table.resetFilters'),
              onReset: () => {
                setStatus(ANY);
                setKind(ANY);
                pages.reset();
              },
            }}
          >
            <FilterSelect
              label={t('breaks.filters.status')}
              anyLabel={t('breaks.filters.anyStatus')}
              value={status}
              onChange={change((value) => setStatus(value as typeof ANY | Break['status']))}
              options={(['OPEN', 'RESOLVED'] as const).map((value) => ({
                value,
                label: t(`breaks.status.${value}`),
              }))}
            />
            <FilterSelect
              label={t('breaks.filters.kind')}
              anyLabel={t('breaks.filters.anyKind')}
              value={kind}
              onChange={change(setKind)}
              options={BREAK_KINDS.map((value) => ({ value, label: kindName(value) }))}
            />
          </FilterMenu>
        }
      />
    </section>
  );
}

/** A request now waiting for a different person's approval: what was asked, and where it is decided. */
interface Waiting {
  approvalId: string;
  summary: string;
  what: 'verify' | 'resolve' | 'suspense' | 'reverse';
}

/**
 * The 202 just answered, until the record's own `pendingApproval` (CR-067) names the same request: the
 * record is re-read after the request, and from then on its notice is the one shown, also after a reload.
 */
function notYetRead(
  waiting: readonly Waiting[],
  pending: components['schemas']['PendingApproval'] | null,
): Waiting[] {
  return waiting.filter((w) => w.approvalId !== pending?.approvalRequestId);
}

function WaitingNotices({ waiting }: { waiting: readonly Waiting[] }) {
  const { t } = useTranslation(['billing', 'common']);
  return (
    <>
      {waiting.map((w) => (
        <Alert key={w.approvalId} severity="warning" title={t(`breaks.waiting.${w.what}`)}>
          <div className="grid gap-1" data-slot="approval-waiting">
            <p>{w.summary}</p>
            <p>{t('breaks.waiting.body')}</p>
            <Link to={`/approvals/${w.approvalId}`} className="text-accent-text underline">
              {t('breaks.waiting.open')}
            </Link>
          </div>
        </Alert>
      ))}
    </>
  );
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[max-content_minmax(0,1fr)]">
      {rows.map(([term, value]) => (
        <div key={term} className="contents">
          <dt className="text-fg-muted">{term}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * One payment check (`getReconciliationBreak`): what disagrees, the payment and record behind it, and how
 * it was resolved. While it is open, a holder of `pay.reconciliation.manage` asks for it to be resolved,
 * and for an unverified mobile money tender either confirms the money arrived (`VERIFIED`, 2.22.0) or, with
 * `pay.payment.reverse`, says it never did (`reversePayment` `MOBILE_MONEY_NOT_RECEIVED`). Each answers 202:
 * nothing changes until a different person approves, which stays on screen in words.
 */
export function ReconciliationBreakScreen() {
  const { t } = useTranslation(['billing', 'common']);
  const { id = '' } = useParams();
  const auth = useAuth();
  const found = useApiQuery('getReconciliationBreak', { path: { id } });
  const paymentId = found.data?.payment?.id ?? null;
  const payment = useApiQuery(
    'getPayment',
    { path: { id: paymentId ?? '' } },
    { enabled: paymentId !== null && auth.can('pay.payment.read') },
  );
  const labels = useStateLabels({
    loading: t('breaks.loadingOne'),
    emptyTitle: t('breaks.notFound'),
    errorTitle: t('breaks.errorOne'),
    deniedTitle: t('breaks.denied'),
  });
  const back = (
    <Link to="/reconciliation" className="text-accent-text underline">
      {t('breaks.back')}
    </Link>
  );
  if (found.error?.status === 404) {
    return (
      <EmptyState
        title={t('breaks.notFound')}
        description={t('common:states.notFoundBody')}
        action={back}
      />
    );
  }
  return (
    <QueryBoundary
      query={found}
      labels={labels}
      isEmpty={() => false}
      loadingFallback={<Skeleton label={labels.loading} shape="block" className="h-64" />}
    >
      {(b) => (
        <BreakDetail
          check={b}
          back={back}
          payment={paymentId === null ? null : (payment.data ?? null)}
        />
      )}
    </QueryBoundary>
  );
}

function BreakDetail({
  check: b,
  back,
  payment,
}: {
  check: Break;
  back: ReactNode;
  payment: Payment | null;
}) {
  const { t } = useTranslation(['billing', 'common']);
  const kindName = useBreakKind();
  const scope = useBranchScope();
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const branch = scope.branches.find((x) => x.id === b.branchId);
  // What to do, for the kinds that need more than the summary; none for the rest.
  const about = t(`breaks.about.${b.kind}` as 'breaks.about.UNVERIFIED_PAYMENT', {
    defaultValue: '',
  });
  const documentName = b.sourceDocument
    ? t(`breaks.docType.${b.sourceDocument.docType}` as 'breaks.docType.PAYMENT', {
        defaultValue: b.sourceDocument.docType,
      })
    : null;
  return (
    <article aria-labelledby="break-title" className="grid gap-4">
      {back}
      <div className="flex flex-wrap items-center gap-3">
        <PageHeader title={kindName(b.kind)} titleId="break-title" />
        <BreakStatusBadge status={b.status} />
      </div>
      <p>{b.summary}</p>
      {about === '' ? null : <p className="text-sm text-fg-muted">{about}</p>}
      <PendingApprovalNotice pending={b.pendingApproval} />
      <WaitingNotices waiting={notYetRead(waiting, b.pendingApproval)} />
      <Card>
        <CardBody>
          <Facts
            rows={[
              [
                t('breaks.fields.amount'),
                b.amountPesewas === null ? (
                  <span className="text-fg-muted">{t('breaks.noAmount')}</span>
                ) : (
                  <MoneyDisplay pesewas={b.amountPesewas} strong />
                ),
              ],
              [t('breaks.fields.branch'), branch?.name ?? b.branchId],
              [t('breaks.fields.raised'), <When key="r" instant={b.raisedAt} />],
              [
                t('breaks.fields.payment'),
                b.payment === null ? (
                  <span className="text-fg-muted">{t('breaks.noPayment')}</span>
                ) : (
                  <Link
                    key="p"
                    to={`/payments/${b.payment.id}`}
                    className="text-accent-text underline"
                  >
                    {b.payment.paymentNo ?? t('breaks.openPayment')}
                  </Link>
                ),
              ],
              [
                t('breaks.fields.record'),
                b.sourceDocument === null || documentName === null ? (
                  <span className="text-fg-muted">{t('breaks.noRecord')}</span>
                ) : b.sourceDocument.number === null ? (
                  documentName
                ) : (
                  `${documentName} ${b.sourceDocument.number}`
                ),
              ],
            ]}
          />
        </CardBody>
      </Card>
      {b.status === 'RESOLVED' ? (
        <Alert severity="good" title={t('breaks.resolved')}>
          <div className="grid gap-1">
            <p>
              {t('breaks.resolvedBy', {
                name: b.resolvedBy?.displayName ?? t('breaks.someone'),
              })}{' '}
              <When instant={b.resolvedAt} />
            </p>
            {b.resolutionNote === null ? null : (
              <p>
                <span className="text-fg-muted">{t('breaks.note')}: </span>
                {b.resolutionNote}
              </p>
            )}
          </div>
        </Alert>
      ) : blocksAsking(b.pendingApproval) ? null : (
        <BreakActions
          check={b}
          payment={payment}
          onWaiting={(w) =>
            setWaiting((now) => [w, ...now.filter((x) => x.approvalId !== w.approvalId)])
          }
        />
      )}
    </article>
  );
}

/** Whether an unverified tender's payment has bounced: then the check is closed with a note alone. */
function bounced(payment: Payment | null): boolean {
  return payment !== null && (payment.status === 'FAILED' || payment.status === 'REVERSED');
}

function BreakActions({
  check: b,
  payment,
  onWaiting,
}: {
  check: Break;
  payment: Payment | null;
  onWaiting: (w: Waiting) => void;
}) {
  const { t } = useTranslation(['billing', 'common']);
  const auth = useAuth();
  const [asking, setAsking] = useState<Posting | null>(null);
  const resolve = useApiMutation('resolveReconciliationBreak', {
    invalidates: ['listReconciliationBreaks', 'getReconciliationBreak'],
  });
  const keyFor = useIntentKey();
  const failure = useStateLabels({
    loading: t('breaks.asking'),
    emptyTitle: t('breaks.notAsked'),
    errorTitle: t('breaks.notAsked'),
    deniedTitle: t('breaks.deniedResolve'),
  });
  const canResolve = auth.can('pay.reconciliation.manage');
  const unverified = b.kind === 'UNVERIFIED_PAYMENT';
  const postings: Posting[] = unverified
    ? bounced(payment)
      ? ['NONE']
      : ['VERIFIED']
    : SUSPENSE_KINDS.includes(b.kind)
      ? ['UNIDENTIFIED_RECEIPT', 'NONE']
      : ['NONE'];
  const what = (posting: Posting): 'verify' | 'resolve' | 'suspense' =>
    posting === 'VERIFIED' ? 'verify' : posting === 'UNIDENTIFIED_RECEIPT' ? 'suspense' : 'resolve';
  return (
    <section aria-labelledby="break-actions" className="grid gap-3">
      <h2 id="break-actions" className="text-lg font-semibold">
        {t('breaks.actions.title')}
      </h2>
      {unverified && bounced(payment) ? (
        <p className="text-sm">{t('breaks.actions.bounced')}</p>
      ) : null}
      {canResolve ? null : <p className="text-sm text-fg-muted">{t('breaks.actions.cannot')}</p>}
      {asking === null ? (
        <MutationFailure error={shownFailure(resolve.error)} labels={failure} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canResolve
          ? postings.map((posting) => (
              <Button
                key={posting}
                variant={posting === 'NONE' ? 'secondary' : 'primary'}
                onClick={() => {
                  resolve.reset();
                  setAsking(posting);
                }}
              >
                <CircleCheck aria-hidden="true" />
                {t(`breaks.actions.${what(posting)}`)}
              </Button>
            ))
          : null}
        {unverified && !bounced(payment) && b.payment !== null ? (
          <NotReceived
            paymentId={b.payment.id}
            amountPesewas={b.amountPesewas}
            label={b.payment.paymentNo ?? t('breaks.thisPayment')}
            onWaiting={onWaiting}
          />
        ) : null}
      </div>
      {asking === null ? null : (
        <ReasonDialog
          open
          onOpenChange={(next) => {
            if (!next) setAsking(null);
          }}
          title={t(`breaks.confirm.${what(asking)}Title`)}
          body={t(`breaks.confirm.${what(asking)}Body`)}
          warning={
            <div className="grid gap-2">
              <dl className="grid grid-cols-[minmax(0,1fr)_max-content] gap-x-4 gap-y-1">
                <dt>{t('breaks.fields.check')}</dt>
                <dd className="text-end">{b.summary}</dd>
                <dt className="font-semibold">{t('breaks.fields.amount')}</dt>
                <dd className="text-end">
                  {b.amountPesewas === null ? (
                    t('breaks.noAmount')
                  ) : (
                    <MoneyDisplay pesewas={b.amountPesewas} strong />
                  )}
                </dd>
              </dl>
              <p data-slot="resolve-approval">{t('breaks.confirm.approval')}</p>
            </div>
          }
          fieldLabel={t(asking === 'VERIFIED' ? 'breaks.confirm.evidence' : 'breaks.confirm.note')}
          fieldHint={t(
            asking === 'VERIFIED' ? 'breaks.confirm.evidenceHint' : 'breaks.confirm.noteHint',
          )}
          submitLabel={t(`breaks.actions.${what(asking)}`)}
          error={shownFailure(resolve.error)}
          failureLabels={failure}
          onConfirm={async (note) => {
            const input = { path: { id: b.id }, body: { note, posting: asking } };
            const answer = await resolve.mutateAsync(input, { idempotencyKey: keyFor(input) });
            onWaiting({
              approvalId: answer.approvalRequestId,
              summary: answer.summary,
              what: what(asking),
            });
            setAsking(null);
          }}
        />
      )}
    </section>
  );
}

/**
 * "Mobile money not received" (`reversePayment` `MOBILE_MONEY_NOT_RECEIVED`, 2.22.0): an unverified offline
 * mobile money tender the provider never paid. The confirmation shows the exact amount; the answer is 202,
 * and nothing changes until a different holder of `pay.reversal.approve` approves.
 */
function NotReceived({
  paymentId,
  amountPesewas,
  label,
  onWaiting,
}: {
  paymentId: string;
  amountPesewas: number | null;
  label: string;
  onWaiting: (w: Waiting) => void;
}) {
  const { t } = useTranslation(['billing', 'common']);
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const reverse = useApiMutation('reversePayment', {
    invalidates: ['getPayment', 'listPayments', 'getReconciliationBreak'],
  });
  const keyFor = useIntentKey();
  const failure = useStateLabels({
    loading: t('customerPayment.reversing'),
    emptyTitle: t('customerPayment.notReversed'),
    errorTitle: t('customerPayment.notReversed'),
    deniedTitle: t('customerPayment.deniedReverse'),
  });
  if (!auth.can('pay.payment.reverse')) return null;
  return (
    <>
      {open ? null : <MutationFailure error={shownFailure(reverse.error)} labels={failure} />}
      <Button
        variant="danger"
        onClick={() => {
          reverse.reset();
          setOpen(true);
        }}
      >
        <Undo2 aria-hidden="true" />
        {t('customerPayment.notReceived')}
      </Button>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={t('customerPayment.notReceivedTitle', { payment: label })}
        body={t('customerPayment.notReceivedBody')}
        warning={
          <div className="grid gap-2">
            <dl className="grid grid-cols-[minmax(0,1fr)_max-content] gap-x-4 gap-y-1">
              <dt>{t('customerPayment.fields.payment')}</dt>
              <dd className="text-end">{label}</dd>
              <dt className="font-semibold">{t('customerPayment.fields.amount')}</dt>
              <dd className="text-end">
                {amountPesewas === null ? (
                  NOT_APPLICABLE
                ) : (
                  <MoneyDisplay pesewas={amountPesewas} strong />
                )}
              </dd>
            </dl>
            <p data-slot="reverse-approval">{t('customerPayment.notReceivedApproval')}</p>
          </div>
        }
        fieldLabel={t('customerPayment.notReceivedNote')}
        fieldHint={t('customerPayment.notReceivedNoteHint')}
        submitLabel={t('customerPayment.notReceivedSubmit')}
        destructive
        error={shownFailure(reverse.error)}
        failureLabels={failure}
        onConfirm={async (note) => {
          const input = {
            path: { id: paymentId },
            body: { reasonCode: 'MOBILE_MONEY_NOT_RECEIVED', note },
          };
          const answer = await reverse.mutateAsync(input, { idempotencyKey: keyFor(input) });
          // Always 202 for this reason (the contract); a 200 would be the payment itself.
          if ('approvalRequestId' in answer) {
            onWaiting({
              approvalId: answer.approvalRequestId,
              summary: answer.summary,
              what: 'reverse',
            });
          }
          setOpen(false);
        }}
      />
    </>
  );
}

/** Whether a payment is an unverified mobile money tender the provider may never have paid. */
export function awaitsVerification(p: Payment): boolean {
  return (
    p.method.kind === 'MOBILE_MONEY' &&
    p.verification === 'UNVERIFIED' &&
    p.status !== 'FAILED' &&
    p.status !== 'REVERSED'
  );
}

/**
 * A customer payment (`getPayment`): how it was paid, whether the provider confirmed it, and what it pays.
 * Every figure, allocated and unallocated included, is the API's. An unverified mobile money tender may be
 * reported as never received, which a different person approves.
 */
export function PaymentScreen() {
  const { t } = useTranslation(['billing', 'common']);
  const { id = '' } = useParams();
  const payment = useApiQuery('getPayment', { path: { id } });
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const labels = useStateLabels({
    loading: t('customerPayment.loading'),
    emptyTitle: t('customerPayment.notFound'),
    errorTitle: t('customerPayment.error'),
    deniedTitle: t('customerPayment.denied'),
  });
  if (payment.error?.status === 404) {
    return (
      <EmptyState
        title={t('customerPayment.notFound')}
        description={t('common:states.notFoundBody')}
      />
    );
  }
  return (
    <QueryBoundary
      query={payment}
      labels={labels}
      isEmpty={() => false}
      loadingFallback={<Skeleton label={labels.loading} shape="block" className="h-64" />}
    >
      {(p) => {
        const name = p.paymentNo ?? t('customerPayment.unnumbered');
        return (
          <article aria-labelledby="customer-payment-title" className="grid gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <IconChip icon={Banknote} tone="accent" />
              <PageHeader title={name} titleId="customer-payment-title" />
              <PaymentStatusBadge status={p.status} />
            </div>
            <PendingApprovalNotice pending={p.pendingApproval} />
            <WaitingNotices waiting={notYetRead(waiting, p.pendingApproval)} />
            {awaitsVerification(p) ? (
              <Alert severity="warning" title={t('customerPayment.unverifiedTitle')}>
                {t('customerPayment.unverifiedBody')}
              </Alert>
            ) : null}
            <Card>
              <CardBody>
                <Facts
                  rows={[
                    [
                      t('customerPayment.fields.amount'),
                      <MoneyDisplay key="a" pesewas={p.amountPesewas} strong />,
                    ],
                    [t('customerPayment.fields.method'), p.method.name],
                    [
                      t('customerPayment.fields.verification'),
                      t(
                        `customerPayment.verification.${p.verification}` as 'customerPayment.verification.UNVERIFIED',
                        { defaultValue: p.verification },
                      ),
                    ],
                    [
                      t('customerPayment.fields.provider'),
                      p.provider === null
                        ? NOT_APPLICABLE
                        : `${p.provider}${p.providerReference === null ? '' : `, ${p.providerReference}`}`,
                    ],
                    [t('customerPayment.fields.payer'), p.payerPhoneMasked ?? NOT_APPLICABLE],
                    [
                      t('customerPayment.fields.customer'),
                      p.customer?.name ?? t('customerPayment.walkIn'),
                    ],
                    [
                      t('customerPayment.fields.order'),
                      p.order === null ? (
                        NOT_APPLICABLE
                      ) : (
                        <Link
                          key="o"
                          to={`/orders/${p.order.id}`}
                          className="text-accent-text underline"
                        >
                          {p.order.number ?? t('customerPayment.openOrder')}
                        </Link>
                      ),
                    ],
                    [t('customerPayment.fields.received'), <When key="r" instant={p.receivedAt} />],
                    [
                      t('customerPayment.fields.cleared'),
                      <When
                        key="c"
                        instant={p.clearedAt}
                        empty={t('customerPayment.notCleared')}
                      />,
                    ],
                    [
                      t('customerPayment.fields.allocated'),
                      <MoneyDisplay key="al" pesewas={p.allocatedPesewas} />,
                    ],
                    [
                      t('customerPayment.fields.unallocated'),
                      <MoneyDisplay key="un" pesewas={p.unallocatedPesewas} />,
                    ],
                    [
                      t('customerPayment.fields.refunded'),
                      <MoneyDisplay key="rf" pesewas={p.refundedPesewas} />,
                    ],
                    ...(p.failureReason === null
                      ? []
                      : ([[t('customerPayment.fields.failure'), p.failureReason]] as [
                          string,
                          ReactNode,
                        ][])),
                    ...(p.reversesPaymentId === null
                      ? []
                      : ([
                          [
                            t('customerPayment.fields.reverses'),
                            <Link
                              key="rv"
                              to={`/payments/${p.reversesPaymentId}`}
                              className="text-accent-text underline"
                            >
                              {t('customerPayment.openReversed')}
                            </Link>,
                          ],
                        ] as [string, ReactNode][])),
                  ]}
                />
              </CardBody>
            </Card>
            {p.allocations.length === 0 ? null : (
              <TableContainer aria-label={t('customerPayment.allocations')}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('customerPayment.columns.document')}</TableHead>
                      <TableHead>{t('customerPayment.columns.direction')}</TableHead>
                      <TableHead numeric>{t('customerPayment.columns.amount')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.allocations.map((a) => (
                      <TableRow key={a.id}>
                        <TableRowHeader>
                          <Link
                            to={`/billing-documents/${a.billingDocument.id}`}
                            className="text-accent-text underline"
                          >
                            {a.billingDocument.number ?? t('customerPayment.openDocument')}
                          </Link>
                        </TableRowHeader>
                        <TableCell label={t('customerPayment.columns.direction')}>
                          {t(
                            `customerPayment.direction.${a.direction}` as 'customerPayment.direction.APPLY',
                            { defaultValue: a.direction },
                          )}
                        </TableCell>
                        <TableCell numeric label={t('customerPayment.columns.amount')}>
                          <MoneyDisplay pesewas={a.amountPesewas} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
            {awaitsVerification(p) && !blocksAsking(p.pendingApproval) ? (
              <div className="flex flex-wrap gap-2">
                <NotReceived
                  paymentId={p.id}
                  amountPesewas={p.amountPesewas}
                  label={name}
                  onWaiting={(w) =>
                    setWaiting((now) => [w, ...now.filter((x) => x.approvalId !== w.approvalId)])
                  }
                />
              </div>
            ) : null}
          </article>
        );
      }}
    </QueryBoundary>
  );
}
