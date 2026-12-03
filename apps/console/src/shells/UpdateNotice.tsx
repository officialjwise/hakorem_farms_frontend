import { useTranslation } from 'react-i18next';
import { Alert, Button } from '@hakorem/ui';
import { applyUpdate, useUpdate } from '../app/update';

/**
 * Says that a new version of the console is ready, and reloads into it only when asked (ADR 0061). While a
 * sale is open on the till the button is not offered and the words say why.
 */
export function UpdateNotice({ till = false }: { till?: boolean }) {
  const { t } = useTranslation('shell');
  const { ready, held } = useUpdate();
  if (!ready) return null;
  return (
    <Alert
      severity="info"
      title={t('update.title')}
      {...(held ? {} : { actions: <Button onClick={applyUpdate}>{t('update.reload')}</Button> })}
    >
      {held ? t('update.afterSale') : t(till ? 'update.tillBody' : 'update.body')}
    </Alert>
  );
}
