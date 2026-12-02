import { Cable, KeyRound, Plus, RefreshCw, Send, Undo2, Webhook } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import type { components } from '@hakorem/api-client';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Checkbox,
  DatePicker,
  Dialog,
  DialogActions,
  EmptyState,
  Field,
  FieldGroup,
  IconChip,
  Input,
  MutationFailure,
  NumberInput,
  QueryBoundary,
  Skeleton,
  StatusBadge,
  Textarea,
  useTableView,
  type BadgeTone,
  type DateString,
} from '@hakorem/ui';
import { useAuth } from '../auth/AuthProvider';
import { shownFailure, useStepUp } from '../auth/StepUp';
import { useBranchScope } from '../branch/branchScope';
import { useApiMutation, useApiQuery } from '../data/api';
import { When } from '../iam/presentation';
import { useIntentKey } from '../lib/queries';
import { ReasonDialog } from '../lib/ReasonDialog';
import { PageHeader } from '../lib/ScreenHeader';
import { useStateLabels } from '../lib/states';
import { TableCard } from '../lib/TableCard';
import { useCursorPages } from '../lib/useCursorPages';
import { ANY, FilterSelect } from '../stock/filters';
import { ShownOnce } from './ShownOnce';

type Integration = components['schemas']['Integration'];
type ApiCredential = components['schemas']['ApiCredential'];
type Endpoint = components['schemas']['WebhookEndpoint'];
type Delivery = components['schemas']['WebhookDelivery'];

/** The API's limits on a key (2.60.0): 1 to 600 calls a minute; it ends within a year. */
const RATE_MIN = 1;
const RATE_MAX = 600;
const RATE_DEFAULT = '60';

const INTEGRATION_TONE: Record<Integration['status'], BadgeTone> = {
  ACTIVE: 'good',
  SUSPENDED: 'warning',
};
const ENDPOINT_TONE: Record<Endpoint['status'], BadgeTone> = {
  ACTIVE: 'good',
  PAUSED: 'slate',
  DISABLED_FAILING: 'critical',
};
const DELIVERY_TONE: Record<Delivery['status'], BadgeTone> = {
  PENDING: 'info',
  DELIVERED: 'good',
  FAILED: 'warning',
  DEAD: 'critical',
};
const DELIVERY_STATUSES = ['PENDING', 'DELIVERED', 'FAILED', 'DEAD'] as const;

/** A whole number of calls a minute from 1 to 600, or null. A count, never money. */
export function rateLimit(typed: string): number | null {
  if (!/^\d+$/.test(typed)) return null;
  const n = Number.parseInt(typed, 10);
  return n >= RATE_MIN && n <= RATE_MAX ? n : null;
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-6">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-fg-muted">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The integrations (FR-API-007, 2.60.0): each outside system that calls the API with its own keys, the
 * roles and branches it reaches, and its webhooks. Read by `api.integration.read`; added and changed by
 * `api.integration.manage` with a fresh authenticator code.
 */
export function IntegrationsScreen() {
  const { t } = useTranslation(['integrations', 'common']);
  const auth = useAuth();
  const pages = useCursorPages();
  const list = useApiQuery('listIntegrations', {
    query: pages.cursor === undefined ? {} : { cursor: pages.cursor },
  });
  const labels = useStateLabels({
    loading: t('list.loading'),
    emptyTitle: t('list.empty'),
    emptyDescription: t('list.emptyBody'),
    errorTitle: t('list.error'),
    deniedTitle: t('list.denied'),
  });
  const view = useTableView<Integration>([
    {
      id: 'name',
      rowHeader: true,
      head: t('columns.name'),
      sortValue: (i) => i.name,
      cell: (i) => (
        <span className="flex items-center gap-3">
          <IconChip icon={Cable} tone="accent" size="sm" />
          <span className="grid min-w-0">
            <Link to={`/integrations/${i.id}`} className="text-accent-text underline">
              {i.name}
            </Link>
            <span className="text-control-sm font-normal text-fg-muted">{i.purpose}</span>
          </span>
        </span>
      ),
    },
    {
      id: 'status',
      head: t('columns.status'),
      sortValue: (i) => i.status,
      cell: (i) => (
        <StatusBadge tone={INTEGRATION_TONE[i.status]} label={t(`status.${i.status}`)} />
      ),
    },
    {
      id: 'keys',
      head: t('columns.keys'),
      numeric: true,
      sortValue: (i) => i.credentialCount,
      cell: (i) => String(i.credentialCount),
    },
    {
      id: 'webhooks',
      head: t('columns.webhooks'),
      numeric: true,
      sortValue: (i) => i.webhookEndpointCount,
      cell: (i) => String(i.webhookEndpointCount),
    },
  ]);
  return (
    <section aria-labelledby="integrations-title" className="grid gap-4">
      <PageHeader
        title={t('list.title')}
        titleId="integrations-title"
        description={t('list.description')}
        actions={
          auth.can('api.integration.manage') ? (
            <Button asChild>
              <Link to="/integrations/new">
                <Plus aria-hidden="true" />
                {t('list.add')}
              </Link>
            </Button>
          ) : null
        }
      />
      <TableCard
        view={view}
        query={list}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('list.title')}
        exportName={t('list.title')}
        pages={{ state: pages, info: (page) => page.page, label: t('list.title') }}
      />
    </section>
  );
}

/**
 * Adding an integration: its name, who answers for it, what it is for, the roles it acts with and the
 * whole branches it reaches. A role that signs in with an authenticator code is never offered (the API
 * refuses it, `TOTP_ROLE`); the server judges the rest and names every rule it breaks at once
 * (`INTEGRATION_SCOPE_TOO_WIDE`), which stays on the form in words.
 */
export function IntegrationCreateScreen() {
  const { t } = useTranslation(['integrations', 'common']);
  const navigate = useNavigate();
  const scope = useBranchScope();
  const roles = useApiQuery('listRoles', { query: { limit: 100 } }, { staleClass: 'reference' });
  const create = useApiMutation('createIntegration', { invalidates: ['listIntegrations'] });
  const stepUp = useStepUp();
  const keyFor = useIntentKey();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [purpose, setPurpose] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const failure = useStateLabels({
    loading: t('create.saving'),
    emptyTitle: t('create.notSaved'),
    errorTitle: t('create.notSaved'),
    deniedTitle: t('create.denied'),
  });
  const labels = useStateLabels({
    loading: t('create.rolesLoading'),
    emptyTitle: t('create.noRoles'),
    errorTitle: t('create.rolesError'),
    deniedTitle: t('create.rolesDenied'),
  });
  const required = t('common:field.required');
  const missing = (value: string) => (checked && value.trim() === '' ? required : undefined);
  const toggle = (list: string[], id: string, on: boolean) =>
    on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (name.trim() === '' || contact.trim() === '' || purpose.trim() === '') return;
    if (roleIds.length === 0) return;
    const body = {
      name: name.trim(),
      ownerContact: contact.trim(),
      purpose: purpose.trim(),
      roleIds,
      ...(branchIds.length === 0 ? {} : { branchIds }),
    };
    void stepUp
      .run(() => create.mutateAsync({ body }, { idempotencyKey: keyFor(body) }))
      .then((made) => {
        if (made !== null) void navigate(`/integrations/${made.id}`);
      })
      .catch(() => undefined);
  };
  return (
    <section aria-labelledby="integration-new-title" className="grid gap-4">
      <Link to="/integrations" className="text-accent-text underline">
        {t('back')}
      </Link>
      <PageHeader
        title={t('create.title')}
        titleId="integration-new-title"
        description={t('create.description')}
      />
      <Card>
        <CardBody>
          {/* Outside the form: a submit inside the dialog would bubble to this form through the portal. */}
          {stepUp.dialog}
          <form className="grid gap-4" onSubmit={submit} noValidate>
            <MutationFailure error={shownFailure(create.error)} labels={failure} />
            <Field label={t('fields.name')} required requiredLabel={required} error={missing(name)}>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
            </Field>
            <Field
              label={t('fields.contact')}
              hint={t('fields.contactHint')}
              required
              requiredLabel={required}
              error={missing(contact)}
            >
              <Input value={contact} onChange={(e) => setContact(e.target.value)} />
            </Field>
            <Field
              label={t('fields.purpose')}
              hint={t('fields.purposeHint')}
              required
              requiredLabel={required}
              error={missing(purpose)}
            >
              <Textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} rows={2} />
            </Field>
            <QueryBoundary query={roles} labels={labels} isEmpty={() => false}>
              {(page) => {
                const usable = page.data.filter((role) => !role.requiresTotp);
                return (
                  <FieldGroup
                    label={t('fields.roles')}
                    hint={t('fields.rolesHint')}
                    required
                    requiredLabel={required}
                    error={checked && roleIds.length === 0 ? t('fields.rolesMissing') : undefined}
                  >
                    {usable.map((role) => (
                      <Checkbox
                        key={role.id}
                        label={role.name}
                        checked={roleIds.includes(role.id)}
                        onCheckedChange={(on) => setRoleIds(toggle(roleIds, role.id, on === true))}
                      />
                    ))}
                  </FieldGroup>
                );
              }}
            </QueryBoundary>
            <FieldGroup label={t('fields.branches')} hint={t('fields.branchesHint')}>
              {scope.branches.map((branch) => (
                <Checkbox
                  key={branch.id}
                  label={branch.name}
                  checked={branchIds.includes(branch.id)}
                  onCheckedChange={(on) => setBranchIds(toggle(branchIds, branch.id, on === true))}
                />
              ))}
            </FieldGroup>
            <div>
              <Button type="submit" loading={create.isPending} loadingLabel={t('create.saving')}>
                {t('create.save')}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </section>
  );
}

/**
 * One integration (`getIntegration`): who answers for it, what it reaches, and whether it is on. Its keys,
 * its webhooks and their delivery history sit below. Suspending stops every key and webhook at once.
 */
export function IntegrationScreen() {
  const { t } = useTranslation(['integrations', 'common']);
  const { id = '' } = useParams();
  const integration = useApiQuery('getIntegration', { path: { id } });
  const labels = useStateLabels({
    loading: t('one.loading'),
    emptyTitle: t('one.notFound'),
    errorTitle: t('one.error'),
    deniedTitle: t('one.denied'),
  });
  const back = (
    <Link to="/integrations" className="text-accent-text underline">
      {t('back')}
    </Link>
  );
  if (integration.error?.status === 404) {
    return (
      <section className="grid gap-4">
        {back}
        <EmptyState title={t('one.notFound')} description={t('common:states.notFoundBody')} />
      </section>
    );
  }
  return (
    <QueryBoundary
      query={integration}
      labels={labels}
      isEmpty={() => false}
      loadingFallback={<Skeleton label={labels.loading} shape="block" className="h-64" />}
    >
      {(i) => (
        <article aria-labelledby="integration-title" className="grid gap-6">
          {back}
          <IntegrationFacts integration={i} />
          <ApiKeys integration={i} />
          <Webhooks integration={i} />
        </article>
      )}
    </QueryBoundary>
  );
}

function IntegrationFacts({ integration: i }: { integration: Integration }) {
  const { t } = useTranslation(['integrations', 'common']);
  const auth = useAuth();
  const scope = useBranchScope();
  const [changing, setChanging] = useState<'suspend' | 'resume' | null>(null);
  const suspend = useApiMutation('suspendIntegration', {
    invalidates: ['getIntegration', 'listIntegrations'],
  });
  const resume = useApiMutation('resumeIntegration', {
    invalidates: ['getIntegration', 'listIntegrations'],
  });
  const stepUp = useStepUp();
  const keyFor = useIntentKey();
  const failure = useStateLabels({
    loading: t('one.changing'),
    emptyTitle: t('one.notChanged'),
    errorTitle: t('one.notChanged'),
    deniedTitle: t('one.changeDenied'),
  });
  const branchNames = i.branchIds.map(
    (branchId) => scope.branches.find((b) => b.id === branchId)?.name ?? branchId,
  );
  const writing = changing === 'resume' ? resume : suspend;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <IconChip icon={Cable} tone="accent" />
        <PageHeader title={i.name} titleId="integration-title" />
        <StatusBadge tone={INTEGRATION_TONE[i.status]} label={t(`status.${i.status}`)} />
      </div>
      {i.status === 'SUSPENDED' ? (
        <Alert severity="warning" title={t('one.suspended')}>
          {t('one.suspendedBody')}
        </Alert>
      ) : null}
      <Card>
        <CardBody className="grid gap-4">
          <Facts
            rows={[
              [t('fields.purpose'), i.purpose],
              [t('fields.contact'), i.ownerContact],
              [t('fields.roles'), i.roles.join(', ')],
              [t('fields.branches'), branchNames.join(', ')],
            ]}
          />
          {auth.can('api.integration.manage') ? (
            <div className="flex flex-wrap gap-2">
              {i.status === 'ACTIVE' ? (
                <Button variant="danger" onClick={() => setChanging('suspend')}>
                  {t('one.suspend')}
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setChanging('resume')}>
                  {t('one.resume')}
                </Button>
              )}
            </div>
          ) : null}
        </CardBody>
      </Card>
      {stepUp.dialog}
      {changing === null ? null : (
        <ReasonDialog
          open
          onOpenChange={(open) => {
            if (!open) setChanging(null);
          }}
          title={changing === 'suspend' ? t('one.suspendTitle') : t('one.resumeTitle')}
          body={
            changing === 'suspend'
              ? t('one.suspendBody', { name: i.name })
              : t('one.resumeBody', { name: i.name })
          }
          submitLabel={changing === 'suspend' ? t('one.suspend') : t('one.resume')}
          destructive={changing === 'suspend'}
          error={shownFailure(writing.error)}
          failureLabels={failure}
          onConfirm={async (reason) => {
            const input = { path: { id: i.id }, body: { reason } };
            const done = await stepUp.run(() =>
              writing.mutateAsync(input, { idempotencyKey: keyFor({ changing, ...input }) }),
            );
            if (done !== null) setChanging(null);
          }}
        />
      )}
    </>
  );
}

/**
 * The integration's keys (`listApiCredentials`), masked to their prefix, never the secret: its limit,
 * when it was last used, when it ends. A new or rotated key's whole value is shown once, in a dialog that
 * says so; a rotated key keeps working for 24 hours so the integration can change over.
 */
function ApiKeys({ integration: i }: { integration: Integration }) {
  const { t } = useTranslation(['integrations', 'common']);
  const auth = useAuth();
  const canManage = auth.can('iam.api_credential.manage') && i.status === 'ACTIVE';
  const keys = useApiQuery(
    'listApiCredentials',
    { query: { integrationId: i.id } },
    { enabled: auth.can('iam.api_credential.read') },
  );
  const create = useApiMutation('createApiCredential', {
    invalidates: ['listApiCredentials', 'getIntegration'],
  });
  const rotate = useApiMutation('rotateApiCredential', {
    invalidates: ['listApiCredentials', 'getIntegration'],
  });
  const revoke = useApiMutation('revokeApiCredential', {
    invalidates: ['listApiCredentials', 'getIntegration'],
  });
  const stepUp = useStepUp();
  const keyFor = useIntentKey();
  const [adding, setAdding] = useState(false);
  const [rate, setRate] = useState(RATE_DEFAULT);
  const [expires, setExpires] = useState('');
  const [tried, setTried] = useState(false);
  const [rotating, setRotating] = useState<ApiCredential | null>(null);
  const [revoking, setRevoking] = useState<ApiCredential | null>(null);
  const [secret, setSecret] = useState<{ value: string; rotated: boolean } | null>(null);
  const labels = useStateLabels({
    loading: t('keys.loading'),
    emptyTitle: t('keys.empty'),
    emptyDescription: t('keys.emptyBody'),
    errorTitle: t('keys.error'),
    deniedTitle: t('keys.denied'),
  });
  const failure = useStateLabels({
    loading: t('keys.saving'),
    emptyTitle: t('keys.notSaved'),
    errorTitle: t('keys.notSaved'),
    deniedTitle: t('keys.changeDenied'),
  });
  // A key rotated out keeps working until its `revokedAt`, which the API sets 24 hours ahead; one revoked
  // or past that is ended. Read when the list is answered, never against a clock ticking in render.
  const answeredAt = keys.dataUpdatedAt;
  const ended = (k: ApiCredential) => k.revokedAt !== null && Date.parse(k.revokedAt) <= answeredAt;
  const view = useTableView<ApiCredential>([
    {
      id: 'key',
      rowHeader: true,
      head: t('keys.columns.key'),
      sortValue: (k) => k.createdAt,
      cell: (k) => (
        <span className="grid">
          <span className="font-mono">{t('keys.masked', { prefix: k.keyPrefix })}</span>
          <span className="text-control-sm text-fg-muted">
            {t('keys.made')} <When instant={k.createdAt} />
          </span>
        </span>
      ),
    },
    {
      id: 'limit',
      head: t('keys.columns.limit'),
      numeric: true,
      sortValue: (k) => k.rateLimitPerMinute,
      cell: (k) => t('keys.perMinute', { count: k.rateLimitPerMinute }),
    },
    {
      id: 'used',
      head: t('keys.columns.used'),
      sortValue: (k) => k.lastUsedAt,
      cell: (k) => <When instant={k.lastUsedAt} empty={t('keys.neverUsed')} />,
    },
    {
      id: 'ends',
      head: t('keys.columns.ends'),
      sortValue: (k) => k.revokedAt ?? k.expiresAt,
      cell: (k) =>
        k.revokedAt === null ? (
          <When instant={k.expiresAt} empty={t('keys.noExpiry')} />
        ) : ended(k) ? (
          <StatusBadge tone="slate" label={t('keys.ended')} />
        ) : (
          <span className="grid">
            <StatusBadge tone="warning" label={t('keys.rotatedOut')} />
            <span className="text-control-sm text-fg-muted">
              {t('keys.endsAt')} <When instant={k.revokedAt} />
            </span>
          </span>
        ),
    },
    {
      id: 'actions',
      head: t('keys.columns.actions'),
      cell: (k) =>
        canManage && k.revokedAt === null ? (
          <span className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                rotate.reset();
                setRotating(k);
              }}
            >
              <RefreshCw aria-hidden="true" />
              {t('keys.rotate', { prefix: k.keyPrefix })}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                revoke.reset();
                setRevoking(k);
              }}
            >
              {t('keys.revoke', { prefix: k.keyPrefix })}
            </Button>
          </span>
        ) : null,
    },
  ]);
  const chosenRate = rateLimit(rate);
  const issue = () => {
    setTried(true);
    if (chosenRate === null) return;
    const body = {
      integrationId: i.id,
      rateLimitPerMinute: chosenRate,
      ...(expires === '' ? {} : { expiresAt: `${expires}T23:59:59.000Z` }),
    };
    void stepUp
      .run(() => create.mutateAsync({ body }, { idempotencyKey: keyFor(body) }))
      .then((answer) => {
        if (answer === null) return;
        setAdding(false);
        setSecret({ value: answer.secret, rotated: false });
      })
      .catch(() => undefined);
  };
  if (!auth.can('iam.api_credential.read')) return null;
  return (
    <section aria-labelledby="keys-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="keys-title" className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound aria-hidden="true" className="size-icon-md text-fg-muted" />
          {t('keys.title')}
        </h2>
        {canManage ? (
          <Button
            variant="secondary"
            onClick={() => {
              create.reset();
              setTried(false);
              setAdding(true);
            }}
          >
            <Plus aria-hidden="true" />
            {t('keys.add')}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-fg-muted">{t('keys.about')}</p>
      {stepUp.dialog}
      {adding || rotating !== null || revoking !== null ? null : (
        <>
          <MutationFailure error={shownFailure(create.error)} labels={failure} />
          <MutationFailure error={shownFailure(rotate.error)} labels={failure} />
          <MutationFailure error={shownFailure(revoke.error)} labels={failure} />
        </>
      )}
      <TableCard
        view={view}
        query={keys}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('keys.title')}
        exportName={t('keys.title')}
      />
      <Dialog
        open={adding}
        onOpenChange={setAdding}
        title={t('keys.addTitle', { name: i.name })}
        description={t('keys.addBody')}
        closeLabel={t('common:actions.close')}
        icon={KeyRound}
        footer={
          <DialogActions cancelLabel={t('common:actions.cancel')} onCancel={() => setAdding(false)}>
            <Button onClick={issue} disabled={create.isPending}>
              {create.isPending ? t('keys.saving') : t('keys.issue')}
            </Button>
          </DialogActions>
        }
      >
        <div className="grid gap-3">
          <MutationFailure error={shownFailure(create.error)} labels={failure} />
          <Field
            label={t('keys.rate')}
            hint={t('keys.rateHint')}
            error={tried && chosenRate === null ? t('keys.rateWrong') : undefined}
          >
            <NumberInput value={rate} onValueChange={setRate} />
          </Field>
          <Field label={t('keys.expires')} hint={t('keys.expiresHint')}>
            <DatePicker
              value={expires as DateString}
              onChange={(event) => setExpires(event.target.value)}
            />
          </Field>
        </div>
      </Dialog>
      {rotating === null ? null : (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setRotating(null);
          }}
          title={t('keys.rotateTitle', { prefix: rotating.keyPrefix })}
          description={t('keys.rotateBody')}
          closeLabel={t('common:actions.close')}
          icon={RefreshCw}
          footer={
            <DialogActions
              cancelLabel={t('common:actions.cancel')}
              onCancel={() => setRotating(null)}
            >
              <Button
                disabled={rotate.isPending}
                onClick={() => {
                  const input = { path: { id: rotating.id } };
                  void stepUp
                    .run(() => rotate.mutateAsync(input, { idempotencyKey: keyFor(input) }))
                    .then((answer) => {
                      if (answer === null) return;
                      setRotating(null);
                      setSecret({ value: answer.secret, rotated: true });
                    })
                    .catch(() => undefined);
                }}
              >
                {rotate.isPending ? t('keys.saving') : t('keys.rotateSubmit')}
              </Button>
            </DialogActions>
          }
        >
          <MutationFailure error={shownFailure(rotate.error)} labels={failure} />
        </Dialog>
      )}
      {revoking === null ? null : (
        <ReasonDialog
          open
          onOpenChange={(open) => {
            if (!open) setRevoking(null);
          }}
          title={t('keys.revokeTitle', { prefix: revoking.keyPrefix })}
          body={t('keys.revokeBody', { name: i.name })}
          submitLabel={t('keys.revokeSubmit')}
          destructive
          error={shownFailure(revoke.error)}
          failureLabels={failure}
          onConfirm={async (reason) => {
            const input = { path: { id: revoking.id }, body: { reason } };
            const done = await stepUp.run(() =>
              revoke.mutateAsync(input, { idempotencyKey: keyFor(input) }),
            );
            if (done !== null) setRevoking(null);
          }}
        />
      )}
      {secret === null ? null : (
        <ShownOnce
          title={secret.rotated ? t('keys.rotatedTitle') : t('keys.issuedTitle')}
          body={secret.rotated ? t('keys.rotatedBody') : t('keys.issuedBody')}
          secret={secret.value}
          copyLabel={t('keys.copy')}
          onDone={() => {
            // The secret goes with the dialog: nothing on the page or in the cache keeps it.
            setSecret(null);
            create.reset();
            rotate.reset();
          }}
        />
      )}
    </section>
  );
}

/**
 * The integration's webhooks (`listWebhookEndpoints`, 2.61.0): where each sends, which events, whether it
 * is on, and its delivery history below. Adding one shows its signing secret once. A paused endpoint can be
 * resumed; one the API disabled after failing (`DISABLED_FAILING`) is resumed the same way once fixed.
 */
function Webhooks({ integration: i }: { integration: Integration }) {
  const { t } = useTranslation(['integrations', 'common']);
  const auth = useAuth();
  const canManage = auth.can('api.webhook.manage') && i.status === 'ACTIVE';
  const endpoints = useApiQuery(
    'listWebhookEndpoints',
    { path: { id: i.id } },
    { enabled: auth.can('api.webhook.read') },
  );
  const events = useApiQuery(
    'listEventTypes',
    { query: { limit: 100 } },
    { staleClass: 'reference', enabled: canManage },
  );
  const create = useApiMutation('createWebhookEndpoint', {
    invalidates: ['listWebhookEndpoints', 'getIntegration'],
  });
  const update = useApiMutation('updateWebhookEndpoint', {
    invalidates: ['listWebhookEndpoints'],
  });
  const test = useApiMutation('testWebhookEndpoint', { invalidates: ['listWebhookDeliveries'] });
  const stepUp = useStepUp();
  const keyFor = useIntentKey();
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [tested, setTested] = useState<string | null>(null);
  const labels = useStateLabels({
    loading: t('hooks.loading'),
    emptyTitle: t('hooks.empty'),
    emptyDescription: t('hooks.emptyBody'),
    errorTitle: t('hooks.error'),
    deniedTitle: t('hooks.denied'),
  });
  const failure = useStateLabels({
    loading: t('hooks.saving'),
    emptyTitle: t('hooks.notSaved'),
    errorTitle: t('hooks.notSaved'),
    deniedTitle: t('hooks.changeDenied'),
  });
  const setStatus = (e: Endpoint, status: 'ACTIVE' | 'PAUSED') => {
    const input = { path: { id: e.id }, body: { version: e.version, status } };
    void stepUp
      .run(() => update.mutateAsync(input, { idempotencyKey: keyFor(input) }))
      .catch(() => undefined);
  };
  const view = useTableView<Endpoint>([
    {
      id: 'url',
      rowHeader: true,
      head: t('hooks.columns.url'),
      sortValue: (e) => e.url,
      cell: (e) => (
        <span className="grid min-w-0">
          <span className="break-all font-mono text-sm">{e.url}</span>
          <span className="text-control-sm text-fg-muted">{e.eventTypes.join(', ')}</span>
        </span>
      ),
    },
    {
      id: 'status',
      head: t('hooks.columns.status'),
      sortValue: (e) => e.status,
      cell: (e) => (
        <span className="grid">
          <StatusBadge tone={ENDPOINT_TONE[e.status]} label={t(`hooks.status.${e.status}`)} />
          {e.failingSince === null ? null : (
            <span className="text-control-sm text-fg-muted">
              {t('hooks.failingSince')} <When instant={e.failingSince} />
            </span>
          )}
        </span>
      ),
    },
    {
      id: 'last',
      head: t('hooks.columns.last'),
      sortValue: (e) => e.lastDeliveryAt,
      cell: (e) => <When instant={e.lastDeliveryAt} empty={t('hooks.never')} />,
    },
    {
      id: 'actions',
      head: t('hooks.columns.actions'),
      cell: (e) =>
        canManage ? (
          <span className="flex flex-wrap gap-2">
            {e.status === 'ACTIVE' ? (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const input = { path: { id: e.id } };
                    setTested(null);
                    void stepUp
                      .run(() => test.mutateAsync(input, { idempotencyKey: keyFor(input) }))
                      .then((answer) => {
                        if (answer !== null) setTested(e.url);
                      })
                      .catch(() => undefined);
                  }}
                >
                  <Send aria-hidden="true" />
                  {t('hooks.test')}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setStatus(e, 'PAUSED')}>
                  {t('hooks.pause')}
                </Button>
              </>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setStatus(e, 'ACTIVE')}>
                {t('hooks.resume')}
              </Button>
            )}
          </span>
        ) : null,
    },
  ]);
  const subscribable = (events.data?.data ?? []).filter((e) => e.subscribable);
  const add = () => {
    setTried(true);
    if (url.trim() === '' || chosen.length === 0) return;
    const input = { path: { id: i.id }, body: { url: url.trim(), eventTypes: chosen } };
    void stepUp
      .run(() => create.mutateAsync(input, { idempotencyKey: keyFor(input) }))
      .then((answer) => {
        if (answer === null) return;
        setAdding(false);
        setSecret(answer.signingSecret);
      })
      .catch(() => undefined);
  };
  if (!auth.can('api.webhook.read')) return null;
  const required = t('common:field.required');
  return (
    <section aria-labelledby="hooks-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="hooks-title" className="flex items-center gap-2 text-lg font-semibold">
          <Webhook aria-hidden="true" className="size-icon-md text-fg-muted" />
          {t('hooks.title')}
        </h2>
        {canManage ? (
          <Button
            variant="secondary"
            onClick={() => {
              create.reset();
              setTried(false);
              setUrl('');
              setChosen([]);
              setAdding(true);
            }}
          >
            <Plus aria-hidden="true" />
            {t('hooks.add')}
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-fg-muted">{t('hooks.about')}</p>
      {stepUp.dialog}
      {tested === null ? null : (
        <Alert severity="good" title={t('hooks.tested')}>
          {t('hooks.testedBody', { url: tested })}
        </Alert>
      )}
      {adding ? null : (
        <>
          <MutationFailure error={shownFailure(create.error)} labels={failure} />
          <MutationFailure error={shownFailure(update.error)} labels={failure} />
          <MutationFailure error={shownFailure(test.error)} labels={failure} />
        </>
      )}
      <TableCard
        view={view}
        query={endpoints}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('hooks.title')}
        exportName={t('hooks.title')}
      />
      <Deliveries endpoints={endpoints.data?.data ?? []} canRedeliver={canManage} />
      <Dialog
        open={adding}
        onOpenChange={setAdding}
        title={t('hooks.addTitle', { name: i.name })}
        description={t('hooks.addBody')}
        closeLabel={t('common:actions.close')}
        icon={Webhook}
        footer={
          <DialogActions cancelLabel={t('common:actions.cancel')} onCancel={() => setAdding(false)}>
            <Button onClick={add} disabled={create.isPending}>
              {create.isPending ? t('hooks.saving') : t('hooks.save')}
            </Button>
          </DialogActions>
        }
      >
        <div className="grid gap-3">
          <MutationFailure error={shownFailure(create.error)} labels={failure} />
          <Field
            label={t('hooks.url')}
            hint={t('hooks.urlHint')}
            required
            requiredLabel={required}
            error={tried && url.trim() === '' ? required : undefined}
          >
            <Input
              type="url"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              autoCapitalize="none"
              spellCheck={false}
            />
          </Field>
          <FieldGroup
            label={t('hooks.events')}
            hint={t('hooks.eventsHint')}
            required
            requiredLabel={required}
            error={tried && chosen.length === 0 ? t('hooks.eventsMissing') : undefined}
          >
            {subscribable.map((event) => (
              <Checkbox
                key={event.type}
                label={`${event.type}: ${event.description}`}
                checked={chosen.includes(event.type)}
                onCheckedChange={(on) =>
                  setChosen(
                    on === true
                      ? [...chosen.filter((x) => x !== event.type), event.type]
                      : chosen.filter((x) => x !== event.type),
                  )
                }
              />
            ))}
          </FieldGroup>
        </div>
      </Dialog>
      {secret === null ? null : (
        <ShownOnce
          title={t('hooks.secretTitle')}
          body={t('hooks.secretBody')}
          secret={secret}
          copyLabel={t('hooks.copy')}
          onDone={() => {
            setSecret(null);
            create.reset();
          }}
        />
      )}
    </section>
  );
}

/**
 * The delivery history (`listWebhookDeliveries`): each event sent to the integration's endpoints, its
 * attempts, the receiver's last answer and the next try. A delivery that ran out of tries (`DEAD`, the dead
 * letter queue) can be sent again with the same delivery and event ids, so a receiver that deduplicates
 * sees it once (`redeliverWebhook`, with the authenticator code).
 */
function Deliveries({
  endpoints,
  canRedeliver,
}: {
  endpoints: readonly Endpoint[];
  canRedeliver: boolean;
}) {
  const { t } = useTranslation(['integrations', 'common']);
  const [endpointId, setEndpointId] = useState<string>(ANY);
  const [status, setStatus] = useState<string>(ANY);
  const pages = useCursorPages();
  const chosenEndpoint = endpointId === ANY ? endpoints[0]?.id : endpointId;
  const list = useApiQuery(
    'listWebhookDeliveries',
    {
      query: {
        ...(chosenEndpoint === undefined ? {} : { endpointId: chosenEndpoint }),
        ...(status === ANY ? {} : { status: status as Delivery['status'] }),
        ...(pages.cursor === undefined ? {} : { cursor: pages.cursor }),
      },
    },
    { enabled: chosenEndpoint !== undefined },
  );
  const redeliver = useApiMutation('redeliverWebhook', { invalidates: ['listWebhookDeliveries'] });
  const stepUp = useStepUp();
  const keyFor = useIntentKey();
  const [resent, setResent] = useState<string | null>(null);
  const labels = useStateLabels({
    loading: t('deliveries.loading'),
    emptyTitle: t('deliveries.empty'),
    emptyDescription: t('deliveries.emptyBody'),
    errorTitle: t('deliveries.error'),
    deniedTitle: t('deliveries.denied'),
  });
  const failure = useStateLabels({
    loading: t('deliveries.resending'),
    emptyTitle: t('deliveries.notResent'),
    errorTitle: t('deliveries.notResent'),
    deniedTitle: t('deliveries.resendDenied'),
  });
  const view = useTableView<Delivery>([
    {
      id: 'event',
      rowHeader: true,
      head: t('deliveries.columns.event'),
      sortValue: (d) => d.createdAt,
      cell: (d) => (
        <span className="grid">
          <span className="font-mono text-sm">{d.eventType}</span>
          <span className="text-control-sm text-fg-muted">
            <When instant={d.createdAt} />
          </span>
        </span>
      ),
    },
    {
      id: 'status',
      head: t('deliveries.columns.status'),
      sortValue: (d) => d.status,
      cell: (d) => (
        <StatusBadge tone={DELIVERY_TONE[d.status]} label={t(`deliveries.status.${d.status}`)} />
      ),
    },
    {
      id: 'attempts',
      head: t('deliveries.columns.attempts'),
      numeric: true,
      sortValue: (d) => d.attempts,
      cell: (d) => String(d.attempts),
    },
    {
      id: 'answer',
      head: t('deliveries.columns.answer'),
      sortValue: (d) => d.lastResponseStatus,
      cell: (d) => (
        <span className="grid">
          <span>
            {d.lastResponseStatus === null
              ? t('deliveries.noAnswer')
              : t('deliveries.httpStatus', { status: d.lastResponseStatus })}
          </span>
          {d.lastError === null ? null : (
            <span className="text-control-sm break-words text-fg-muted">{d.lastError}</span>
          )}
        </span>
      ),
    },
    {
      id: 'next',
      head: t('deliveries.columns.next'),
      sortValue: (d) => d.deliveredAt ?? d.nextAttemptAt,
      cell: (d) =>
        d.deliveredAt !== null ? (
          <span>
            {t('deliveries.deliveredAt')} <When instant={d.deliveredAt} />
          </span>
        ) : (
          <When instant={d.nextAttemptAt} empty={t('deliveries.noMoreTries')} />
        ),
    },
    {
      id: 'actions',
      head: t('deliveries.columns.actions'),
      cell: (d) =>
        canRedeliver && d.status === 'DEAD' ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={redeliver.isPending}
            onClick={() => {
              const input = { path: { id: d.id } };
              setResent(null);
              void stepUp
                .run(() => redeliver.mutateAsync(input, { idempotencyKey: keyFor(input) }))
                .then((answer) => {
                  if (answer !== null) setResent(d.eventType);
                })
                .catch(() => undefined);
            }}
          >
            <Undo2 aria-hidden="true" />
            {t('deliveries.resend', { event: d.eventType })}
          </Button>
        ) : null,
    },
  ]);
  if (endpoints.length === 0) return null;
  return (
    <section aria-labelledby="deliveries-title" className="grid gap-3">
      <h3 id="deliveries-title" className="font-semibold">
        {t('deliveries.title')}
      </h3>
      <p className="text-sm text-fg-muted">{t('deliveries.about')}</p>
      {stepUp.dialog}
      {resent === null ? null : (
        <Alert severity="good" title={t('deliveries.resent')}>
          {t('deliveries.resentBody', { event: resent })}
        </Alert>
      )}
      <MutationFailure error={shownFailure(redeliver.error)} labels={failure} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FilterSelect
          label={t('deliveries.endpoint')}
          anyLabel={endpoints[0]?.url ?? ''}
          value={endpointId}
          onChange={(value) => {
            setEndpointId(value);
            pages.reset();
          }}
          options={endpoints.slice(1).map((e) => ({ value: e.id, label: e.url }))}
        />
        <FilterSelect
          label={t('deliveries.statusFilter')}
          anyLabel={t('deliveries.anyStatus')}
          value={status}
          onChange={(value) => {
            setStatus(value);
            pages.reset();
          }}
          options={DELIVERY_STATUSES.map((value) => ({
            value,
            label: t(`deliveries.status.${value}`),
          }))}
        />
      </div>
      <TableCard
        view={view}
        query={list}
        labels={labels}
        rows={(page) => page.data}
        rowKey={(row) => row.id}
        tableLabel={t('deliveries.title')}
        exportName={t('deliveries.title')}
        pages={{ state: pages, info: (page) => page.page, label: t('deliveries.title') }}
      />
    </section>
  );
}
