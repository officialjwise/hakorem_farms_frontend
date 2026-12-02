import { KeyRound } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Checkbox, CopyId, Dialog, Field } from '@hakorem/ui';

/**
 * A secret the API shows once (2.60.0, 2.61.0): an API key's whole value, or a webhook's signing secret.
 * The server keeps only a hash or a sealed copy, and answers a replay of the request with
 * `API_KEY_SHOWN_ONCE` or `WEBHOOK_SECRET_SHOWN_ONCE`, so this dialog is the one time anyone sees it. It
 * says so, offers a copy button, and closes only once the person says they have kept it. The caller drops
 * the secret (its mutation's `reset()`) in `onDone`: nothing keeps it after.
 */
export function ShownOnce({
  title,
  body,
  secret,
  copyLabel,
  onDone,
}: {
  title: string;
  body: string;
  secret: string;
  copyLabel: string;
  onDone: () => void;
}) {
  const { t } = useTranslation(['integrations', 'common']);
  const [kept, setKept] = useState(false);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && kept) onDone();
      }}
      title={title}
      description={body}
      closeLabel={t('common:actions.close')}
      icon={KeyRound}
      footer={
        <Button disabled={!kept} onClick={onDone}>
          {t('once.done')}
        </Button>
      }
    >
      <div className="grid gap-3">
        <Alert severity="warning" title={t('once.onlyNow')}>
          {t('once.onlyNowBody')}
        </Alert>
        <div className="break-all font-mono text-sm" data-slot="shown-once">
          <CopyId
            value={secret}
            copyLabel={copyLabel}
            copiedLabel={t('common:copyId.copied')}
            failedLabel={t('common:copyId.failed')}
          />
        </div>
        <Field label={t('once.kept')}>
          <Checkbox checked={kept} onCheckedChange={(value) => setKept(value === true)} />
        </Field>
      </div>
    </Dialog>
  );
}
