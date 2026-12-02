import { CircleAlert, CircleCheck, FileSpreadsheet, Hourglass } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import type { components } from '@hakorem/api-client';
import {
  Alert,
  Button,
  Card,
  CardBody,
  EmptyState,
  IconChip,
  QueryBoundary,
  Skeleton,
  StatusBadge,
  useTableView,
  type BadgeTone,
} from '@hakorem/ui';
import { useApiQuery } from '../data/api';
import { When } from '../iam/presentation';
import { PageHeader } from '../lib/ScreenHeader';
import { useStateLabels } from '../lib/states';
import { TableCard } from '../lib/TableCard';
import { useCursorPages } from '../lib/useCursorPages';
import { useListedCodes } from './exporting';

type ReportRun = components['schemas']['ReportRun'];

/** How often a file being made is asked after: the worker makes it within the minute (2.54.0). */
const QUEUED_POLL_MS = 4000;

const STATUS: Record<ReportRun['status'], { tone: BadgeTone; icon: typeof CircleCheck }> = {
  READY: { tone: 'good', icon: CircleCheck },
  QUEUED: { tone: 'info', icon: Hourglass },
  FAILED: { tone: 'critical', icon: CircleAlert },
};

function RunStatus({ status }: { status: ReportRun['status'] }) {
  const { t } = useTranslation(['reports', 'common']);
  return (
    <StatusBadge
      tone={STATUS[status].tone}
      icon={STATUS[status].icon}
      label={t(`runs.statusNames.${status}`)}
    />
  );
}

/** A report's name as the API lists it to this person, else its code. */
function useReportName() {
  const { definitions } = useListedCodes();
  return (code: string) => definitions.get(code)?.name ?? code;
}

/**
 * Your report files (`listReportRuns`, 2.54.0): the reports this person ran or exported, and the files a
 * schedule made for them (2.56.0). The API lists a person's own runs only, and the list carries no file
 * link: a run's own page asks for one.
 */
export function ReportRunsScreen() {
  const { t } = useTranslation(['reports', 'common']);
  const name = useReportName();
  const pages = useCursorPages();
  const list = useApiQuery('listReportRuns', {
    query: pages.cursor === undefined ? {} : { cursor: pages.cursor },
  });
  const labels = useStateLabels({
    loading: t('runs.loading'),
    emptyTitle: t('runs.empty'),
    emptyDescription: t('runs.emptyBody'),
    errorTitle: t('runs.error'),
    deniedTitle: t('runs.denied'),
  });
  const view = useTableView<ReportRun>([
    {
      id: 'report',
      rowHeader: true,
      head: t('runs.report'),
      sortValue: (run) => name(run.reportCode),
      cell: (run) => (
        <span className="flex items-center gap-3">
          <IconChip icon={FileSpreadsheet} tone="accent" size="sm" />
          <Link to={`/reports/runs/${run.id}`} className="text-accent-text underline">
            {name(run.reportCode)}
          </Link>
        </span>
      ),
    },
    {
      id: 'format',
      head: t('runs.format'),
      sortValue: (run) => run.format,
      cell: (run) => t(`runs.formatNames.${run.format}`),
    },
    {
      id: 'status',
      head: t('runs.status'),
      sortValue: (run) => run.status,
      cell: (run) => <RunStatus status={run.status} />,
    },
    {
      id: 'rows',
      head: t('runs.rows'),
      numeric: true,
      sortValue: (run) => run.rowCount,
      cell: (run) => (run.rowCount === null ? '—' : String(run.rowCount)),
    },
    {
      id: 'created',
      head: t('runs.created'),
      sortValue: (run) => run.createdAt,
      cell: (run) => <When instant={run.createdAt} />,
    },
  ]);
  return (
    <section aria-labelledby="runs-title" className="grid gap-4">
      <PageHeader
        title={t('runs.title')}
        titleId="runs-title"
        description={t('runs.description')}
      />
      <TableCard
        view={view}
        query={list}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('runs.title')}
        exportName={t('runs.title')}
        pages={{ state: pages, info: (page) => page.page, label: t('runs.title') }}
      />
    </section>
  );
}

/**
 * One report file (`getReportRun`): what was asked, its status, and for a ready file the API's signed
 * link, which lasts five minutes; asking again gives a fresh one. A file being made is asked after until
 * it is ready or has failed. The scheduled report's notification opens this page (2.56.0).
 */
export function ReportRunScreen() {
  const { t } = useTranslation(['reports', 'common']);
  const { id = '' } = useParams();
  const name = useReportName();
  const [settled, setSettled] = useState(false);
  const run = useApiQuery(
    'getReportRun',
    { path: { id } },
    { refetchInterval: settled ? false : QUEUED_POLL_MS },
  );
  const state = run.data?.status;
  useEffect(() => {
    if (state !== undefined && state !== 'QUEUED') setSettled(true);
  }, [state]);
  const labels = useStateLabels({
    loading: t('runs.one.loading'),
    emptyTitle: t('runs.one.notFound'),
    errorTitle: t('runs.one.error'),
    deniedTitle: t('runs.one.denied'),
  });
  const back = (
    <Link to="/reports/runs" className="text-accent-text underline">
      {t('runs.one.back')}
    </Link>
  );
  if (run.error?.status === 404) {
    return (
      <section className="grid gap-4">
        {back}
        <EmptyState title={t('runs.one.notFound')} description={t('common:states.notFoundBody')} />
      </section>
    );
  }
  return (
    <QueryBoundary
      query={run}
      labels={labels}
      isEmpty={() => false}
      loadingFallback={<Skeleton label={labels.loading} shape="block" className="h-48" />}
    >
      {(r) => {
        const asked = Object.entries(r.parameters);
        return (
          <article aria-labelledby="run-title" className="grid gap-4">
            {back}
            <div className="flex flex-wrap items-center gap-3">
              <PageHeader title={name(r.reportCode)} titleId="run-title" />
              <RunStatus status={r.status} />
            </div>
            <Card>
              <CardBody>
                <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-6">
                  <dt className="text-fg-muted">{t('runs.format')}</dt>
                  <dd>{t(`runs.formatNames.${r.format}`)}</dd>
                  <dt className="text-fg-muted">{t('runs.one.parameters')}</dt>
                  <dd>
                    {asked.length === 0
                      ? t('runs.one.noParameters')
                      : asked.map(([key, value]) => `${key}: ${String(value)}`).join(', ')}
                  </dd>
                  <dt className="text-fg-muted">{t('runs.rows')}</dt>
                  <dd>{r.rowCount === null ? '—' : String(r.rowCount)}</dd>
                  <dt className="text-fg-muted">{t('runs.created')}</dt>
                  <dd>
                    <When instant={r.createdAt} />
                  </dd>
                </dl>
              </CardBody>
            </Card>
            {r.status === 'QUEUED' ? (
              <p role="status" className="text-sm text-fg-muted">
                {t('queued')}
              </p>
            ) : r.status === 'FAILED' ? (
              <Alert severity="critical" title={t('runFailed')}>
                {t('runFailedBody')}
              </Alert>
            ) : r.file === null ? (
              <p className="text-sm text-fg-muted">{t('runs.one.screen')}</p>
            ) : (
              <Alert severity="good" title={t('runs.one.ready')}>
                <div className="grid gap-2">
                  <a
                    href={r.file.url}
                    className="text-accent-text underline"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t('download')}
                  </a>
                  <span>{t('linkLasts')}</span>
                  <div>
                    <Button variant="secondary" onClick={() => void run.refetch()}>
                      {t('runs.one.getLink')}
                    </Button>
                  </div>
                </div>
              </Alert>
            )}
          </article>
        );
      }}
    </QueryBoundary>
  );
}
