import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { components } from '@hakorem/api-client';
import { Alert, MutationFailure, type ExportMenuItem } from '@hakorem/ui';
import { useAuth } from '../auth/AuthProvider';
import { shownFailure, useStepUp } from '../auth/StepUp';
import { useApiMutation, useApiQuery } from '../data/api';
import { useIntentKey } from '../lib/queries';
import { useStateLabels } from '../lib/states';

type Definition = components['schemas']['ReportDefinition'];
type ReportRun = components['schemas']['ReportRun'];
type FileFormat = 'XLSX' | 'PDF';

/** How often a queued file is asked after: the worker makes it within the minute (2.54.0). */
const QUEUED_POLL_MS = 4000;

/** What a report's Export menu offers beyond the page as CSV, and what came of the last export. */
export interface ReportExporting {
  items: ExportMenuItem[];
  status: ReactNode;
}

/**
 * The reports `listReportDefinitions` lists for the caller: which reports the API answers them, with
 * the parameters each takes, its formats, whether they may export it and whether an export is bulk.
 */
export function useListedCodes() {
  // The reports a person may run change with a deploy or a grant, not by the minute: reference data.
  const listing = useApiQuery(
    'listReportDefinitions',
    { query: { limit: 100 } },
    { staleClass: 'reference' },
  );
  const definitions = new Map((listing.data?.data ?? []).map((d) => [d.code, d] as const));
  const codes = new Set(definitions.keys());
  return { listing, codes, definitions };
}

/**
 * Export as a spreadsheet or PDF: the API builds the file (`runReport`, `rpt.report.export`), in the
 * formats the report's definition lists. A bulk export (the customer list at any size, or any report
 * over a hundred rows, 2.54.0) asks for the person's authenticator code: the API answers 403 `STEP_UP_REQUIRED`,
 * the step-up dialog asks, and the same export (the same idempotency key) is asked again. The file is
 * queued (202) and made by the worker; the page asks after it until it is ready, then shows the API's
 * five-minute link. Every state stays on the page in words, the failure included.
 */
export function useReportExport(
  code: string,
  parameters: Record<string, string>,
  definition: Definition | undefined,
): ReportExporting {
  const { t } = useTranslation(['reports', 'common']);
  const auth = useAuth();
  const run = useApiMutation('runReport');
  const stepUp = useStepUp();
  const keyFor = useIntentKey();
  const [queued, setQueued] = useState<string | null>(null);
  const labels = useStateLabels({
    loading: t('exporting'),
    emptyTitle: t('notExported'),
    errorTitle: t('notExported'),
    deniedTitle: t('exportDenied'),
  });
  const formats = (definition?.formats ?? []).filter(
    (format): format is FileFormat => format === 'XLSX' || format === 'PDF',
  );
  const allowed = definition !== undefined && definition.canExport && auth.can('rpt.report.export');
  if (!allowed || formats.length === 0) {
    return { items: [], status: null };
  }
  const go = (format: FileFormat) => {
    const body = { parameters, format };
    setQueued(null);
    void stepUp
      .run(() => run.mutateAsync({ path: { code }, body }, { idempotencyKey: keyFor(body) }))
      .then((answer) => {
        if (answer !== null && 'id' in answer && answer.file === null) setQueued(answer.id);
      })
      .catch(() => undefined);
  };
  const bulk = definition.isBulk ? ` ${t('bulkNote')}` : '';
  const items: ExportMenuItem[] = formats.map((format) => ({
    id: format.toLowerCase(),
    label: `${format === 'XLSX' ? t('xlsx') : t('pdf')}${bulk}`,
    onSelect: () => go(format),
    disabled: run.isPending,
  }));
  const answered = run.data !== undefined && 'id' in run.data ? run.data : null;
  const error = shownFailure(run.error);
  const status = (
    <>
      {stepUp.dialog}
      {run.isPending ? (
        <p role="status" className="text-sm text-fg-muted">
          {t('exporting')}
        </p>
      ) : error !== null ? (
        <MutationFailure error={error} labels={labels} />
      ) : queued !== null ? (
        <QueuedFile runId={queued} />
      ) : answered !== null && answered.file !== null ? (
        <FileLink run={answered} />
      ) : null}
    </>
  );
  return { items, status };
}

/** The API's signed link to a file that is ready, and that it lasts five minutes. */
function FileLink({ run }: { run: ReportRun }) {
  const { t } = useTranslation(['reports', 'common']);
  if (run.file === null) return null;
  return (
    <p role="status" className="grid gap-0.5 text-sm">
      <a
        href={run.file.url}
        className="text-accent-text underline"
        target="_blank"
        rel="noreferrer"
      >
        {t('download')}
      </a>
      <span className="text-fg-muted">{t('linkLasts')}</span>
    </p>
  );
}

/**
 * A file the worker is making: asked after every few seconds (`getReportRun`) until it is ready or has
 * failed. The run is also listed on "Your report files", so leaving the page loses nothing.
 */
export function QueuedFile({ runId }: { runId: string }) {
  const { t } = useTranslation(['reports', 'common']);
  const [settled, setSettled] = useState(false);
  const run = useApiQuery(
    'getReportRun',
    { path: { id: runId } },
    { refetchInterval: settled ? false : QUEUED_POLL_MS },
  );
  const state = run.data?.status;
  useEffect(() => {
    if (state !== undefined && state !== 'QUEUED') setSettled(true);
  }, [state]);
  const labels = useStateLabels({
    loading: t('exporting'),
    emptyTitle: t('notExported'),
    errorTitle: t('runNotRead'),
    deniedTitle: t('exportDenied'),
  });
  if (run.error !== null) return <MutationFailure error={run.error} labels={labels} />;
  const latest = run.data;
  if (latest === undefined || latest.status === 'QUEUED') {
    return (
      <p role="status" className="text-sm text-fg-muted">
        {t('queued')}{' '}
        <Link to={`/reports/runs/${runId}`} className="text-accent-text underline">
          {t('openRun')}
        </Link>
      </p>
    );
  }
  if (latest.status === 'FAILED') {
    return (
      <Alert severity="critical" title={t('runFailed')}>
        {t('runFailedBody')}
      </Alert>
    );
  }
  return <FileLink run={latest} />;
}

/**
 * A statement's file, through `runReport` under its own code (CR-062, 2.57.0), offered only once
 * `listReportDefinitions` lists that code to the caller; until then the Export menu has the page as CSV
 * alone. The exception report's file (`DAILY_EXCEPTIONS`) is offered the same way.
 */
export function useStatementExport(
  code: string,
  parameters: Record<string, string>,
): ReportExporting {
  const { definitions } = useListedCodes();
  return useReportExport(code, parameters, definitions.get(code));
}
