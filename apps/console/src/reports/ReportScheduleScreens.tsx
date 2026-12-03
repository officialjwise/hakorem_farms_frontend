import { CalendarClock, CirclePause, CirclePlay } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import type { components } from '@hakorem/api-client';
import {
  Button,
  Card,
  CardBody,
  Checkbox,
  Field,
  FieldGroup,
  IconChip,
  MutationFailure,
  QueryBoundary,
  Radio,
  RadioGroup,
  Select,
  Skeleton,
  StatusBadge,
  useTableView,
} from '@hakorem/ui';
import { useAuth } from '../auth/AuthProvider';
import { shownFailure } from '../auth/StepUp';
import { useBranchScope } from '../branch/branchScope';
import { useApiAllPages, useApiMutation, useApiQuery } from '../data/api';
import { When } from '../iam/presentation';
import { uniqueById, useIntentKey } from '../lib/queries';
import { PageHeader } from '../lib/ScreenHeader';
import { useStateLabels } from '../lib/states';
import { TableCard } from '../lib/TableCard';
import { useCursorPages } from '../lib/useCursorPages';
import { useListedCodes } from './exporting';
import { clockOf, cronOf, timeOf, type Frequency } from './schedule';

type Schedule = components['schemas']['ReportSchedule'];
type Definition = components['schemas']['ReportDefinition'];
type FileFormat = Schedule['format'];
type Relative = 'YESTERDAY' | 'TODAY';

const ALL = 'ALL';
const FREQUENCIES: readonly Frequency[] = ['DAILY', 'WEEKLY', 'MONTHLY'];
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const;
const MONTH_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const HOURS = Array.from({ length: 24 }, (_, i) => i);
type Weekday = '0' | '1' | '2' | '3' | '4' | '5' | '6';

function weekdayKey(day: number) {
  return `schedules.weekdays.${String(day) as Weekday}` as const;
}

function two(n: number): string {
  return String(n).padStart(2, '0');
}

/** Every five minutes, and a schedule's own minute when it is between them. */
function minutesWith(own: number): number[] {
  const steps = Array.from({ length: 12 }, (_, i) => i * 5);
  return Number.isNaN(own) || steps.includes(own) ? steps : [...steps, own].sort((a, b) => a - b);
}

/** A schedule's time in words, or the API's cron as it is when it is not one the form writes. */
function useWhenWords() {
  const { t } = useTranslation('reports');
  return (cron: string) => {
    const time = timeOf(cron);
    if (time === null) return t('schedules.asWritten', { cron });
    const day =
      time.frequency === 'WEEKLY' ? t(weekdayKey(time.dayOfWeek)) : String(time.dayOfMonth);
    return t(`schedules.every.${time.frequency}`, { day, time: clockOf(time) });
  };
}

function relativeOf(schedule: Schedule): Relative | null {
  const value = schedule.parameters['relativeDate'];
  return value === 'YESTERDAY' || value === 'TODAY' ? value : null;
}

/** The reports a person may schedule: listed to them, exported by them, and not a bulk export. */
function schedulable(definitions: Map<string, Definition>): Definition[] {
  return [...definitions.values()].filter(
    (d) =>
      d.canExport && !d.isBulk && d.formats.some((format) => format === 'PDF' || format === 'XLSX'),
  );
}

/**
 * Scheduled reports (`listReportSchedules`, 2.56.0, FR-RPT-006): which report, when in Accra time, what
 * each file covers, the branch, the file, who it is sent to, when it was last sent, and whether it is on.
 * Someone who manages schedules pauses or resumes one here (`updateReportSchedule`, at the version read)
 * and opens it to change when or who. A refusal stays on the page in words.
 */
export function ReportSchedulesScreen() {
  const { t } = useTranslation(['reports', 'common']);
  const auth = useAuth();
  const manage = auth.can('rpt.schedule.manage');
  const scope = useBranchScope();
  const { definitions } = useListedCodes();
  const whenWords = useWhenWords();
  const pages = useCursorPages();
  const list = useApiQuery('listReportSchedules', {
    query: pages.cursor === undefined ? {} : { cursor: pages.cursor },
  });
  const update = useApiMutation('updateReportSchedule', { invalidates: ['listReportSchedules'] });
  const keyFor = useIntentKey();
  const [busy, setBusy] = useState<string | null>(null);
  const name = (code: string) => definitions.get(code)?.name ?? code;
  const branchName = (id: string | null) =>
    id === null
      ? t('schedules.allBranches')
      : (scope.branches.find((branch) => branch.id === id)?.name ?? id);
  const labels = useStateLabels({
    loading: t('schedules.loading'),
    emptyTitle: t('schedules.empty'),
    emptyDescription: manage ? t('schedules.emptyBodyManage') : t('schedules.emptyBody'),
    errorTitle: t('schedules.error'),
    deniedTitle: t('schedules.denied'),
  });
  const failure = useStateLabels({
    loading: t('schedules.pausing'),
    emptyTitle: t('schedules.notChanged'),
    errorTitle: t('schedules.notChanged'),
    deniedTitle: t('schedules.notChanged'),
  });
  const toggle = (schedule: Schedule) => {
    const body = { version: schedule.version, isActive: !schedule.isActive };
    setBusy(schedule.id);
    update
      .mutateAsync(
        { path: { id: schedule.id }, body },
        { idempotencyKey: keyFor({ id: schedule.id, ...body }) },
      )
      .catch(() => undefined)
      .finally(() => setBusy(null));
  };
  const view = useTableView<Schedule>([
    {
      id: 'report',
      rowHeader: true,
      head: t('schedules.report'),
      sortValue: (s) => name(s.reportCode),
      cell: (s) => (
        <span className="flex items-center gap-3">
          <IconChip icon={CalendarClock} tone="accent" size="sm" />
          {name(s.reportCode)}
        </span>
      ),
    },
    {
      id: 'when',
      head: t('schedules.when'),
      sortValue: (s) => s.cron,
      cell: (s) => whenWords(s.cron),
    },
    {
      id: 'covers',
      head: t('schedules.covers'),
      sortValue: (s) => relativeOf(s) ?? '',
      cell: (s) => {
        const relative = relativeOf(s);
        return relative === null ? '—' : t(`schedules.relative.${relative}`);
      },
    },
    {
      id: 'branch',
      head: t('schedules.branch'),
      sortValue: (s) => branchName(s.branchId),
      cell: (s) => branchName(s.branchId),
    },
    {
      id: 'format',
      head: t('schedules.format'),
      sortValue: (s) => s.format,
      cell: (s) => t(`runs.formatNames.${s.format}`),
    },
    {
      id: 'recipients',
      head: t('schedules.recipients'),
      sortValue: (s) => s.recipients.map((r) => r.displayName).join(', '),
      cell: (s) => s.recipients.map((r) => r.displayName).join(', '),
    },
    {
      id: 'lastRun',
      head: t('schedules.lastRun'),
      sortValue: (s) => s.lastRunAt ?? '',
      cell: (s) => <When instant={s.lastRunAt} empty={t('schedules.notYet')} />,
    },
    {
      id: 'status',
      head: t('schedules.status'),
      sortValue: (s) => (s.isActive ? 1 : 0),
      cell: (s) => (
        <StatusBadge
          tone={s.isActive ? 'good' : 'slate'}
          icon={s.isActive ? CirclePlay : CirclePause}
          label={s.isActive ? t('schedules.on') : t('schedules.paused')}
        />
      ),
    },
    ...(manage
      ? [
          {
            id: 'actions',
            head: t('schedules.actions'),
            cell: (s: Schedule) => {
              const report = name(s.reportCode);
              return (
                <span className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={
                      s.isActive
                        ? t('schedules.pauseLabel', { report })
                        : t('schedules.resumeLabel', { report })
                    }
                    loading={busy === s.id}
                    loadingLabel={s.isActive ? t('schedules.pausing') : t('schedules.resuming')}
                    disabled={busy !== null && busy !== s.id}
                    onClick={() => toggle(s)}
                  >
                    {s.isActive ? t('schedules.pause') : t('schedules.resume')}
                  </Button>
                  <Link
                    to={`/reports/schedules/${s.id}`}
                    className="text-accent-text underline"
                    aria-label={t('schedules.changeLabel', { report })}
                  >
                    {t('schedules.change')}
                  </Link>
                </span>
              );
            },
          },
        ]
      : []),
  ]);
  return (
    <section aria-labelledby="schedules-title" className="grid gap-4">
      <Link to="/reports" className="text-accent-text underline">
        {t('title')}
      </Link>
      <PageHeader
        title={t('schedules.title')}
        titleId="schedules-title"
        description={t('schedules.description')}
        actions={
          manage ? (
            <Button asChild>
              <Link to="/reports/schedules/new">{t('schedules.new')}</Link>
            </Button>
          ) : undefined
        }
      />
      <MutationFailure error={shownFailure(update.error)} labels={failure} />
      <TableCard
        view={view}
        query={list}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('schedules.title')}
        exportName={t('schedules.title')}
        pages={{ state: pages, info: (page) => page.page, label: t('schedules.title') }}
      />
    </section>
  );
}

/**
 * The people a schedule may be sent to (`listReportScheduleRecipients`, CR-068, 2.64.0): the active staff
 * the API judges may run and export this report at this branch, as `createReportSchedule` judges each
 * recipient. Asked for everyone who may schedule, so the Accountant, who cannot read staff accounts, chooses
 * too. Before a report is chosen there is no one to ask about but the maker. Who is already on a schedule
 * stays offered, so they can be taken off.
 */
function usePeople(
  reportCode: string,
  branchId: string | null,
  chosen: readonly { id: string; displayName: string }[],
) {
  const auth = useAuth();
  const asked = reportCode !== '';
  const listing = useApiAllPages(
    'listReportScheduleRecipients',
    { query: { reportCode, ...(branchId === null ? {} : { branchId }), limit: 100 } },
    { staleClass: 'reference', enabled: asked },
  );
  const me = auth.session?.principal ?? null;
  const people = new Map<string, string>();
  if (me !== null) people.set(me.id, me.displayName);
  for (const person of [...chosen, ...uniqueById(listing.data?.items ?? [])]) {
    people.set(person.id, person.displayName);
  }
  return { asked, listing, meId: me?.id ?? null, people: [...people.entries()] };
}

function Recipients({
  reportCode,
  branchId,
  chosen,
  initial,
  onChange,
  error,
}: {
  reportCode: string;
  branchId: string | null;
  chosen: string[];
  initial: readonly { id: string; displayName: string }[];
  onChange: (ids: string[]) => void;
  error: string | undefined;
}) {
  const { t } = useTranslation(['reports', 'common']);
  const { asked, listing, meId, people } = usePeople(reportCode, branchId, initial);
  if (asked && listing.isPending) return <Skeleton label={t('schedules.form.peopleLoading')} />;
  return (
    <FieldGroup
      label={t('schedules.form.recipients')}
      hint={asked ? t('schedules.form.recipientsHint') : t('schedules.form.recipientsAfterReport')}
      required
      requiredLabel={t('common:field.required')}
      error={error ?? (asked && listing.isError ? t('schedules.form.peopleError') : undefined)}
    >
      {people.map(([id, displayName]) => (
        <Checkbox
          key={id}
          label={id === meId ? t('schedules.form.you', { name: displayName }) : displayName}
          checked={chosen.includes(id)}
          onCheckedChange={(on) =>
            onChange(
              on === true
                ? [...chosen.filter((x) => x !== id), id]
                : chosen.filter((x) => x !== id),
            )
          }
        />
      ))}
    </FieldGroup>
  );
}

/** How often, which day and what time, in words; the cron is written from them (`schedule.ts`). */
function WhenFields({
  frequency,
  dayOfWeek,
  dayOfMonth,
  hour,
  minute,
  onFrequency,
  onDayOfWeek,
  onDayOfMonth,
  onHour,
  onMinute,
}: {
  frequency: Frequency;
  dayOfWeek: string;
  dayOfMonth: string;
  hour: string;
  minute: string;
  onFrequency: (value: Frequency) => void;
  onDayOfWeek: (value: string) => void;
  onDayOfMonth: (value: string) => void;
  onHour: (value: string) => void;
  onMinute: (value: string) => void;
}) {
  const { t } = useTranslation(['reports', 'common']);
  return (
    <>
      <RadioGroup asChild value={frequency} onValueChange={(v) => onFrequency(v as Frequency)}>
        <FieldGroup label={t('schedules.form.frequency')}>
          {FREQUENCIES.map((f) => (
            <Radio key={f} value={f} label={t(`schedules.form.frequencies.${f}`)} />
          ))}
        </FieldGroup>
      </RadioGroup>
      {frequency === 'WEEKLY' ? (
        <Field label={t('schedules.form.dayOfWeek')}>
          <Select
            value={dayOfWeek}
            onValueChange={onDayOfWeek}
            options={WEEKDAYS.map((d) => ({
              value: String(d),
              label: t(weekdayKey(d)),
            }))}
          />
        </Field>
      ) : null}
      {frequency === 'MONTHLY' ? (
        <Field label={t('schedules.form.dayOfMonth')} hint={t('schedules.form.dayOfMonthHint')}>
          <Select
            value={dayOfMonth}
            onValueChange={onDayOfMonth}
            options={MONTH_DAYS.map((d) => ({ value: String(d), label: String(d) }))}
          />
        </Field>
      ) : null}
      <FieldGroup label={t('schedules.form.time')}>
        <span className="flex flex-wrap gap-3">
          <Field label={t('schedules.form.hour')}>
            <Select
              value={hour}
              onValueChange={onHour}
              options={HOURS.map((h) => ({ value: String(h), label: two(h) }))}
            />
          </Field>
          <Field label={t('schedules.form.minute')}>
            <Select
              value={minute}
              onValueChange={onMinute}
              options={minutesWith(Number.parseInt(minute, 10)).map((m) => ({
                value: String(m),
                label: two(m),
              }))}
            />
          </Field>
        </span>
      </FieldGroup>
    </>
  );
}

/** The form's time fields, with what they start as. */
function useWhen(cron: string | null) {
  const start = cron === null ? null : timeOf(cron);
  const [frequency, setFrequency] = useState<Frequency>(start?.frequency ?? 'DAILY');
  const [dayOfWeek, setDayOfWeek] = useState(String(start?.dayOfWeek ?? 1));
  const [dayOfMonth, setDayOfMonth] = useState(String(start?.dayOfMonth ?? 1));
  const [hour, setHour] = useState(String(start?.hour ?? 6));
  const [minute, setMinute] = useState(String(start?.minute ?? 30));
  const cronNow = cronOf({
    frequency,
    hour: Number.parseInt(hour, 10),
    minute: Number.parseInt(minute, 10),
    dayOfWeek: Number.parseInt(dayOfWeek, 10),
    dayOfMonth: Number.parseInt(dayOfMonth, 10),
  });
  return {
    cron: cronNow,
    fields: {
      frequency,
      dayOfWeek,
      dayOfMonth,
      hour,
      minute,
      onFrequency: setFrequency,
      onDayOfWeek: setDayOfWeek,
      onDayOfMonth: setDayOfMonth,
      onHour: setHour,
      onMinute: setMinute,
    },
  };
}

/**
 * Scheduling a report (`createReportSchedule`, 2.56.0). Only a report the person may export themself,
 * and not a bulk export (which needs an authenticator code each time), is offered; the API checks the
 * rest (the maker may run it at that branch, the period, each recipient) and names every broken rule at
 * once, which stays on the form in words.
 */
export function ReportScheduleNewScreen() {
  const { t } = useTranslation(['reports', 'common']);
  const navigate = useNavigate();
  const auth = useAuth();
  const scope = useBranchScope();
  const { listing, definitions } = useListedCodes();
  const create = useApiMutation('createReportSchedule', { invalidates: ['listReportSchedules'] });
  const keyFor = useIntentKey();
  const when = useWhen(null);
  const [code, setCode] = useState('');
  const [branch, setBranch] = useState(scope.branchId ?? ALL);
  const [relative, setRelative] = useState<Relative>('YESTERDAY');
  const [format, setFormat] = useState<FileFormat | ''>('');
  const me = auth.session?.principal;
  const [recipients, setRecipients] = useState<string[]>(me === undefined ? [] : [me.id]);
  const [checked, setChecked] = useState(false);
  const labels = useStateLabels({
    loading: t('loading'),
    emptyTitle: t('schedules.form.noReports'),
    emptyDescription: t('schedules.form.noReportsBody'),
    errorTitle: t('error'),
    deniedTitle: t('schedules.form.denied'),
  });
  const failure = useStateLabels({
    loading: t('schedules.form.saving'),
    emptyTitle: t('schedules.form.notSaved'),
    errorTitle: t('schedules.form.notSaved'),
    deniedTitle: t('schedules.form.notSaved'),
  });
  const offered = schedulable(definitions);
  const definition = definitions.get(code);
  const formats = (definition?.formats ?? []).filter(
    (f): f is FileFormat => f === 'PDF' || f === 'XLSX',
  );
  const chosenFormat: FileFormat | null =
    format !== '' && formats.includes(format) ? format : (formats[0] ?? null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (definition === undefined || chosenFormat === null) return;
    if (recipients.length === 0) return;
    const body = {
      reportCode: definition.code,
      ...(branch === ALL ? {} : { branchId: branch }),
      parameters: { relativeDate: relative },
      cron: when.cron,
      format: chosenFormat,
      recipientIds: recipients,
    };
    create
      .mutateAsync({ body }, { idempotencyKey: keyFor(body) })
      .then(() => navigate('/reports/schedules'))
      .catch(() => undefined);
  };
  return (
    <section aria-labelledby="schedule-new-title" className="grid gap-4">
      <Link to="/reports/schedules" className="text-accent-text underline">
        {t('schedules.form.back')}
      </Link>
      <PageHeader
        title={t('schedules.form.title')}
        titleId="schedule-new-title"
        description={t('schedules.form.description')}
      />
      <QueryBoundary query={listing} labels={labels} isEmpty={() => offered.length === 0}>
        {() => (
          <Card>
            <CardBody>
              <form className="grid gap-4" onSubmit={submit} noValidate>
                <MutationFailure error={shownFailure(create.error)} labels={failure} />
                <Field
                  label={t('schedules.form.report')}
                  hint={t('schedules.form.reportHint')}
                  required
                  requiredLabel={t('common:field.required')}
                  error={
                    checked && definition === undefined
                      ? t('schedules.form.reportMissing')
                      : undefined
                  }
                >
                  <Select
                    value={code}
                    onValueChange={setCode}
                    placeholder={t('schedules.form.reportPlaceholder')}
                    options={offered.map((d) => ({ value: d.code, label: d.name }))}
                  />
                </Field>
                <Field label={t('schedules.form.branch')}>
                  <Select
                    value={branch}
                    onValueChange={setBranch}
                    options={[
                      { value: ALL, label: t('schedules.allBranches') },
                      ...scope.branches.map((b) => ({ value: b.id, label: b.name })),
                    ]}
                  />
                </Field>
                <RadioGroup
                  asChild
                  value={relative}
                  onValueChange={(v) => setRelative(v as Relative)}
                >
                  <FieldGroup label={t('schedules.form.covers')}>
                    <Radio value="YESTERDAY" label={t('schedules.relative.YESTERDAY')} />
                    <Radio value="TODAY" label={t('schedules.relative.TODAY')} />
                  </FieldGroup>
                </RadioGroup>
                <WhenFields {...when.fields} />
                {formats.length > 1 ? (
                  <RadioGroup
                    asChild
                    value={chosenFormat ?? ''}
                    onValueChange={(v) => setFormat(v as FileFormat)}
                  >
                    <FieldGroup label={t('schedules.form.format')}>
                      {formats.map((f) => (
                        <Radio key={f} value={f} label={t(`runs.formatNames.${f}`)} />
                      ))}
                    </FieldGroup>
                  </RadioGroup>
                ) : null}
                <Recipients
                  reportCode={definition?.code ?? ''}
                  branchId={branch === ALL ? null : branch}
                  chosen={recipients}
                  initial={[]}
                  onChange={setRecipients}
                  error={
                    checked && recipients.length === 0
                      ? t('schedules.form.recipientsMissing')
                      : undefined
                  }
                />
                <div>
                  <Button
                    type="submit"
                    loading={create.isPending}
                    loadingLabel={t('schedules.form.saving')}
                  >
                    {t('schedules.form.save')}
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        )}
      </QueryBoundary>
    </section>
  );
}

/**
 * Changing when a scheduled report is sent, or who it is sent to (`updateReportSchedule`, at the version
 * read). The report, its branch, what it covers and its file stay, as the API keeps them. There is no
 * read of one schedule, so it is found in the list the person can read.
 */
export function ReportScheduleEditScreen() {
  const { t } = useTranslation(['reports', 'common']);
  const { id = '' } = useParams();
  const list = useApiAllPages(
    'listReportSchedules',
    { query: { limit: 100 } },
    { staleClass: 'reference' },
  );
  const labels = useStateLabels({
    loading: t('schedules.loading'),
    emptyTitle: t('schedules.form.notFound'),
    emptyDescription: t('schedules.form.notFoundBody'),
    errorTitle: t('schedules.error'),
    deniedTitle: t('schedules.form.denied'),
  });
  return (
    <section aria-labelledby="schedule-edit-title" className="grid gap-4">
      <Link to="/reports/schedules" className="text-accent-text underline">
        {t('schedules.form.back')}
      </Link>
      <PageHeader
        title={t('schedules.form.editTitle')}
        titleId="schedule-edit-title"
        description={t('schedules.form.editDescription')}
      />
      <QueryBoundary
        query={list}
        labels={labels}
        isEmpty={(all) => !all.items.some((s) => s.id === id)}
      >
        {(all) => {
          const schedule = all.items.find((s) => s.id === id);
          return schedule === undefined ? null : (
            <EditForm key={schedule.version} schedule={schedule} />
          );
        }}
      </QueryBoundary>
    </section>
  );
}

function EditForm({ schedule }: { schedule: Schedule }) {
  const { t } = useTranslation(['reports', 'common']);
  const navigate = useNavigate();
  const { definitions } = useListedCodes();
  const whenWords = useWhenWords();
  const update = useApiMutation('updateReportSchedule', { invalidates: ['listReportSchedules'] });
  const keyFor = useIntentKey();
  const when = useWhen(schedule.cron);
  const [recipients, setRecipients] = useState(schedule.recipients.map((r) => r.id));
  const [checked, setChecked] = useState(false);
  const failure = useStateLabels({
    loading: t('schedules.form.saving'),
    emptyTitle: t('schedules.notChanged'),
    errorTitle: t('schedules.notChanged'),
    deniedTitle: t('schedules.notChanged'),
  });
  const relative = relativeOf(schedule);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (recipients.length === 0) return;
    const body = { version: schedule.version, cron: when.cron, recipientIds: recipients };
    update
      .mutateAsync(
        { path: { id: schedule.id }, body },
        { idempotencyKey: keyFor({ id: schedule.id, ...body }) },
      )
      .then(() => navigate('/reports/schedules'))
      .catch(() => undefined);
  };
  return (
    <Card>
      <CardBody>
        <dl className="mb-4 grid gap-x-4 gap-y-1 sm:grid-cols-[max-content_minmax(0,1fr)]">
          <dt className="text-fg-muted">{t('schedules.report')}</dt>
          <dd>{definitions.get(schedule.reportCode)?.name ?? schedule.reportCode}</dd>
          <dt className="text-fg-muted">{t('schedules.when')}</dt>
          <dd>{whenWords(schedule.cron)}</dd>
          <dt className="text-fg-muted">{t('schedules.covers')}</dt>
          <dd>{relative === null ? '—' : t(`schedules.relative.${relative}`)}</dd>
          <dt className="text-fg-muted">{t('schedules.format')}</dt>
          <dd>{t(`runs.formatNames.${schedule.format}`)}</dd>
        </dl>
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <MutationFailure error={shownFailure(update.error)} labels={failure} />
          <WhenFields {...when.fields} />
          <Recipients
            reportCode={schedule.reportCode}
            branchId={schedule.branchId}
            chosen={recipients}
            initial={schedule.recipients}
            onChange={setRecipients}
            error={
              checked && recipients.length === 0 ? t('schedules.form.recipientsMissing') : undefined
            }
          />
          <div>
            <Button
              type="submit"
              loading={update.isPending}
              loadingLabel={t('schedules.form.saving')}
            >
              {t('schedules.form.saveChange')}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
