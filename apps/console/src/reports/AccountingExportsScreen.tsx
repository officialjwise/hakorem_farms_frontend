import { BookOpenCheck, FileDown } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { components } from '@hakorem/api-client';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Field,
  IconChip,
  MutationFailure,
  Select,
  useTableView,
} from '@hakorem/ui';
import { useAuth } from '../auth/AuthProvider';
import { shownFailure, useStepUp } from '../auth/StepUp';
import { useBranchScope } from '../branch/branchScope';
import { useApiMutation, useApiQuery } from '../data/api';
import { When } from '../iam/presentation';
import { useIntentKey } from '../lib/queries';
import { PageHeader } from '../lib/ScreenHeader';
import { useStateLabels } from '../lib/states';
import { TableCard } from '../lib/TableCard';
import { useCursorPages } from '../lib/useCursorPages';

type AccountingExport = components['schemas']['AccountingExport'];
type Period = components['schemas']['AccountingPeriod'];

const EVERY_BRANCH = 'ALL';

/** The one format the export port answers (2.62.0): every journal line, as CSV. */
const FORMAT = 'CSV_GENERIC_JOURNAL' as const;

/**
 * The accounting export (FR-API-012, 2.62.0): a locked or closed month's journal lines as one CSV for the
 * accountant's own package, for every branch or one. The API builds the file and checks it against the
 * trial balance to the pesewa, or makes nothing; asking again for the same month answers the same file.
 * Making one needs the person's authenticator code (step-up); the console adds, checks and totals nothing.
 */
export function AccountingExportsScreen() {
  const { t } = useTranslation(['reports', 'common']);
  const auth = useAuth();
  const pages = useCursorPages();
  const list = useApiQuery('listAccountingExports', {
    query: pages.cursor === undefined ? {} : { cursor: pages.cursor },
  });
  const labels = useStateLabels({
    loading: t('accounting.loading'),
    emptyTitle: t('accounting.empty'),
    emptyDescription: t('accounting.emptyBody'),
    errorTitle: t('accounting.error'),
    deniedTitle: t('accounting.denied'),
  });
  const month = (p: { fiscalYear: number; periodNo: number }) =>
    t('accounting.month', { no: p.periodNo, year: p.fiscalYear });
  const view = useTableView<AccountingExport>([
    {
      id: 'period',
      rowHeader: true,
      head: t('accounting.columns.period'),
      sortValue: (e) => `${e.period.fiscalYear}-${String(e.period.periodNo).padStart(2, '0')}`,
      cell: (e) => (
        <span className="flex items-center gap-3">
          <IconChip icon={BookOpenCheck} tone="accent" size="sm" />
          {month(e.period)}
        </span>
      ),
    },
    {
      id: 'branch',
      head: t('accounting.columns.branch'),
      sortValue: (e) => e.branch?.code ?? '',
      cell: (e) => e.branch?.name ?? t('accounting.everyBranch'),
    },
    {
      id: 'rows',
      head: t('accounting.columns.rows'),
      numeric: true,
      sortValue: (e) => e.entriesCount,
      cell: (e) => String(e.entriesCount),
    },
    {
      id: 'made',
      head: t('accounting.columns.made'),
      sortValue: (e) => e.recordedAt,
      cell: (e) => (
        <span className="grid">
          <When instant={e.recordedAt} />
          <span className="text-control-sm text-fg-muted">{e.actor.displayName}</span>
        </span>
      ),
    },
    {
      id: 'file',
      head: t('accounting.columns.file'),
      cell: (e) => <FileLink fileId={e.file.id} name={e.file.originalName} hash={e.contentHash} />,
    },
  ]);
  return (
    <section aria-labelledby="accounting-title" className="grid gap-4">
      <PageHeader
        title={t('accounting.title')}
        titleId="accounting-title"
        description={t('accounting.description')}
      />
      {auth.can('api.accounting_export.create') ? <NewExport /> : null}
      <TableCard
        view={view}
        query={list}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('accounting.title')}
        exportName={t('accounting.title')}
        pages={{ state: pages, info: (page) => page.page, label: t('accounting.title') }}
      />
    </section>
  );
}

/** The stored file, through a signed link that lasts five minutes, asked for when the person wants it. */
function FileLink({ fileId, name, hash }: { fileId: string; name: string; hash: string }) {
  const { t } = useTranslation(['reports', 'common']);
  const signed = useApiMutation('createFileSignedUrl');
  const labels = useStateLabels({
    loading: t('accounting.linking'),
    emptyTitle: t('accounting.notLinked'),
    errorTitle: t('accounting.notLinked'),
    deniedTitle: t('accounting.fileDenied'),
  });
  const link = signed.data;
  return (
    <span className="grid gap-1">
      {link === undefined ? (
        <Button
          variant="secondary"
          size="sm"
          loading={signed.isPending}
          loadingLabel={t('accounting.linking')}
          onClick={() => signed.mutate({ path: { id: fileId } })}
        >
          <FileDown aria-hidden="true" />
          {t('accounting.getFile', { name })}
        </Button>
      ) : (
        <a href={link.url} className="text-accent-text underline" target="_blank" rel="noreferrer">
          {t('accounting.openFile', { name })}
        </a>
      )}
      <span className="break-all text-control-sm text-fg-muted">
        {t('accounting.hash', { hash })}
      </span>
      <MutationFailure error={signed.error} labels={labels} />
    </span>
  );
}

/**
 * Making an export: a locked or closed month (`listAccountingPeriods`), every branch or one the person
 * holds. Only those months are offered; an open month is said in words. The API answers the export, or
 * refuses it in words (`ACCOUNTING_EXPORT_INVALID`); a refusal stays on the page.
 */
function NewExport() {
  const { t } = useTranslation(['reports', 'common']);
  const auth = useAuth();
  const scope = useBranchScope();
  const periods = useApiQuery(
    'listAccountingPeriods',
    { query: { limit: 24 } },
    { staleClass: 'working', enabled: auth.can('fin.period.read') },
  );
  const create = useApiMutation('createAccountingExport', {
    invalidates: ['listAccountingExports'],
  });
  const stepUp = useStepUp();
  const keyFor = useIntentKey();
  const [periodId, setPeriodId] = useState('');
  const [branch, setBranch] = useState<string>(EVERY_BRANCH);
  const [checked, setChecked] = useState(false);
  const [made, setMade] = useState<AccountingExport | null>(null);
  const failure = useStateLabels({
    loading: t('accounting.making'),
    emptyTitle: t('accounting.notMade'),
    errorTitle: t('accounting.notMade'),
    deniedTitle: t('accounting.makeDenied'),
  });
  const exportable = (periods.data?.data ?? []).filter(
    (p: Period) => p.status === 'LOCKED' || p.status === 'CLOSED',
  );
  const required = t('common:field.required');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (periodId === '') return;
    const body = {
      periodId,
      format: FORMAT,
      ...(branch === EVERY_BRANCH ? {} : { branchId: branch }),
    };
    setMade(null);
    void stepUp
      .run(() => create.mutateAsync({ body }, { idempotencyKey: keyFor(body) }))
      .then((answer) => {
        if (answer !== null) setMade(answer);
      })
      .catch(() => undefined);
  };
  return (
    <Card aria-labelledby="accounting-new-title">
      <CardBody>
        {/* Outside the form: a submit inside the dialog would bubble to this form through the portal. */}
        {stepUp.dialog}
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <h2 id="accounting-new-title" className="font-semibold">
            {t('accounting.new')}
          </h2>
          <p className="text-sm text-fg-muted">{t('accounting.newBody')}</p>
          <MutationFailure error={shownFailure(create.error)} labels={failure} />
          {made === null ? null : (
            <Alert
              severity="good"
              title={t('accounting.made', {
                month: t('accounting.month', {
                  no: made.period.periodNo,
                  year: made.period.fiscalYear,
                }),
              })}
            >
              {t('accounting.madeBody', { count: made.entriesCount })}
            </Alert>
          )}
          {periods.status === 'error' ? (
            <p className="text-sm text-fg-muted">{t('accounting.periodsUnread')}</p>
          ) : null}
          {!auth.can('fin.period.read') ? (
            <p className="text-sm text-fg-muted">{t('accounting.periodsDenied')}</p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t('accounting.period')}
              hint={t('accounting.periodHint')}
              required
              requiredLabel={required}
              error={checked && periodId === '' ? required : undefined}
            >
              <Select
                value={periodId}
                onValueChange={setPeriodId}
                placeholder={
                  periods.status === 'success' && exportable.length === 0
                    ? t('accounting.noLockedMonth')
                    : t('accounting.choosePeriod')
                }
                options={exportable.map((p) => ({
                  value: p.id,
                  label: `${t('accounting.month', { no: p.periodNo, year: p.fiscalYear })}, ${t(
                    `accounting.periodStatus.${p.status}` as 'accounting.periodStatus.LOCKED',
                  )}`,
                }))}
              />
            </Field>
            <Field label={t('accounting.branch')} hint={t('accounting.branchHint')}>
              <Select
                value={branch}
                onValueChange={setBranch}
                options={[
                  { value: EVERY_BRANCH, label: t('accounting.everyBranch') },
                  ...scope.branches.map((b) => ({ value: b.id, label: b.name })),
                ]}
              />
            </Field>
          </div>
          <p className="text-sm text-fg-muted">{t('accounting.format')}</p>
          <div>
            <Button type="submit" loading={create.isPending} loadingLabel={t('accounting.making')}>
              {t('accounting.make')}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
