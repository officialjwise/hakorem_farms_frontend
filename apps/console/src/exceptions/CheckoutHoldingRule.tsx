import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Card,
  CardBody,
  Dialog,
  DialogActions,
  Field,
  MutationFailure,
  NumberInput,
} from '@hakorem/ui';
import { useAuth } from '../auth/AuthProvider';
import { shownFailure, useStepUp } from '../auth/StepUp';
import { useApiMutation, useApiQuery } from '../data/api';
import { When } from '../iam/presentation';
import { useIntentKey } from '../lib/queries';
import { useStateLabels } from '../lib/states';

/** The setting behind `CHECKOUT_HOLDING` (2.49.0, R18): farm-wide, a whole number from 1. */
export const CHECKOUT_HOLDING_KEY = 'rpt.checkout_holding.unpaid_checkouts';

/** The typed count as a whole number from 1, or null. A count, never money, so no decimal is involved. */
export function wholeFromOne(typed: string): number | null {
  if (!/^\d+$/.test(typed)) return null;
  const n = Number.parseInt(typed, 10);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/**
 * How many storefront checkouts one address may let end unpaid in a day, with none paid, before the report
 * raises "Checkouts left unpaid" (`CHECKOUT_HOLDING`). Read by anyone who reads settings; changed only by
 * the Owner (`aud.setting.manage` and `rpt.exception_rules.manage`), with a fresh step-up code. The report
 * judges each checkout by the value in force when it ended, so a change never rewrites an earlier day.
 */
export function CheckoutHoldingRule() {
  const { t } = useTranslation(['exceptions', 'common']);
  const auth = useAuth();
  const canRead = auth.can('aud.setting.read');
  const canChange = auth.can('aud.setting.manage') && auth.can('rpt.exception_rules.manage');
  // Farm-wide, so no branch is sent. Read to check how the report judges: `working`.
  const settings = useApiQuery(
    'listSettings',
    { query: { prefix: CHECKOUT_HOLDING_KEY } },
    { staleClass: 'working', enabled: canRead },
  );
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [tried, setTried] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const stepUp = useStepUp();
  const update = useApiMutation('updateSetting', { invalidates: ['listSettings'] });
  const keyFor = useIntentKey();
  const failure = useStateLabels({
    loading: t('rule.saving'),
    emptyTitle: t('rule.notSaved'),
    errorTitle: t('rule.notSaved'),
    deniedTitle: t('rule.denied'),
  });
  if (!canRead) return null;
  const setting = settings.data?.data.find(
    (s) => s.key === CHECKOUT_HOLDING_KEY && s.branchId === null,
  );
  const current = typeof setting?.value === 'number' ? setting.value : null;
  const chosen = wholeFromOne(typed);
  const error = chosen === null ? t('rule.wholeFromOne') : undefined;
  return (
    <Card aria-labelledby="checkout-holding-title">
      <CardBody className="grid gap-2">
        <h2 id="checkout-holding-title" className="flex items-center gap-2 font-semibold">
          <SlidersHorizontal aria-hidden="true" className="size-icon-md text-fg-muted" />
          {t('rule.title')}
        </h2>
        {settings.status === 'pending' ? (
          <p className="text-sm text-fg-muted">{t('rule.loading')}</p>
        ) : settings.status === 'error' ? (
          <p className="text-sm text-fg-muted">{t('rule.unread')}</p>
        ) : (
          <p data-slot="checkout-holding">
            {current === null ? t('rule.default') : t('rule.value', { count: current })}{' '}
            {setting === undefined ? null : (
              <span className="text-sm text-fg-muted">
                {t('rule.changedBy', { name: setting.updatedBy.displayName })}{' '}
                <When instant={setting.updatedAt} />
              </span>
            )}
          </p>
        )}
        <p className="text-sm text-fg-muted">{t('rule.about')}</p>
        {saved === null ? null : (
          <Alert severity="good" title={t('rule.saved', { count: saved })}>
            {t('rule.savedBody')}
          </Alert>
        )}
        {open ? null : <MutationFailure error={shownFailure(update.error)} labels={failure} />}
        {canChange && settings.status === 'success' ? (
          <div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                update.reset();
                setTyped(current === null ? '' : String(current));
                setTried(false);
                setOpen(true);
              }}
            >
              {t('rule.change')}
            </Button>
          </div>
        ) : null}
        {stepUp.dialog}
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title={t('rule.dialogTitle')}
          description={t('rule.dialogBody')}
          closeLabel={t('common:actions.close')}
          icon={SlidersHorizontal}
          footer={
            <DialogActions cancelLabel={t('common:actions.cancel')} onCancel={() => setOpen(false)}>
              <Button
                disabled={update.isPending}
                onClick={() => {
                  setTried(true);
                  if (chosen === null) return;
                  // The version in force, 0 while the documented default applies (409 otherwise).
                  const input = {
                    path: { key: CHECKOUT_HOLDING_KEY },
                    body: { value: chosen, version: setting?.version ?? 0 },
                  };
                  void stepUp
                    .run(() => update.mutateAsync(input, { idempotencyKey: keyFor(input) }))
                    .then((answer) => {
                      if (answer === null) return;
                      setSaved(chosen);
                      setOpen(false);
                    })
                    .catch(() => undefined);
                }}
              >
                {update.isPending ? t('rule.saving') : t('rule.save')}
              </Button>
            </DialogActions>
          }
        >
          <div className="grid gap-3">
            <MutationFailure error={shownFailure(update.error)} labels={failure} />
            <Field
              label={t('rule.field')}
              hint={t('rule.fieldHint')}
              error={tried ? error : undefined}
            >
              <NumberInput value={typed} onValueChange={setTyped} />
            </Field>
          </div>
        </Dialog>
      </CardBody>
    </Card>
  );
}
