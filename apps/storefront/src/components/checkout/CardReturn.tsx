'use client';

import Link from 'next/link';
import { Alert, Button, ErrorState, Skeleton } from '@hakorem/ui';
import { useApiQuery } from '../../lib/browserApi';
import { useKeptCardOrder, type CardOrder } from '../../lib/cardOrder';
import { fill, refusal, word, type Words } from '../../lib/words';
import { referenceCopy, RequestReference } from '../RequestReference';
import { ShopData } from '../ShopData';
import { OrderTrackingView } from '../track/OrderTrackingView';

/**
 * Back from the card provider's page (contract 2.53.0, CR-065). The order is the one this tab kept when it
 * was placed (`lib/cardOrder.ts`), read with `trackOrder` and its tracking token. Whether the card was paid
 * is the order's own status, never Paystack's `reference` in the address: PLACED waits for the payment's
 * verified answer, CANCELLED or VOIDED did not get one in time, and anything after PLACED is paid and
 * confirmed (the order is confirmed only when its payment clears, `placeOrder`). Said in words, and it
 * stays on screen; the order's progress follows.
 *
 * A browser that kept nothing (another phone, a private window, a new tab) cannot know the order, so it
 * says to open the link in the tracking SMS. A public page: there is no permission-denied state.
 */
export function CardReturn({ words }: { words: Words }) {
  return (
    <ShopData>
      <Kept words={words} />
    </ShopData>
  );
}

function Kept({ words }: { words: Words }) {
  const { order, read } = useKeptCardOrder();
  const w = (path: string) => word(words, `checkout.return.${path}`);
  if (!read) return <Skeleton label={w('loading')} shape="block" className="h-64" />;
  if (order === null) {
    return (
      <div className="grid gap-4">
        <Alert severity="info" title={w('unknown.title')}>
          <p>{w('unknown.body')}</p>
        </Alert>
        <BackToShop words={words} />
      </div>
    );
  }
  return <Payment order={order} words={words} />;
}

function BackToShop({ words }: { words: Words }) {
  return (
    <div>
      <Button asChild variant="secondary">
        <Link href="/">{word(words, 'checkout.return.continue')}</Link>
      </Button>
    </div>
  );
}

function Payment({ order, words }: { order: CardOrder; words: Words }) {
  const w = (path: string) => word(words, `checkout.return.${path}`);
  const tracking = useApiQuery('trackOrder', { path: { token: order.trackingToken } });
  if (tracking.isPending) return <Skeleton label={w('loading')} shape="block" className="h-64" />;
  if (tracking.data === undefined) {
    // Failed before any answer; a failed check after an answer keeps the answer and says why below.
    const error = tracking.error;
    if (error?.status === 404) {
      return (
        <div className="grid gap-4">
          <Alert severity="warning" title={w('notFound.title')}>
            <p>{fill(w('notFound.body'), { orderNo: order.orderNo })}</p>
          </Alert>
          <BackToShop words={words} />
        </div>
      );
    }
    const retry = (
      <Button
        onClick={() => void tracking.refetch()}
        loading={tracking.isFetching}
        loadingLabel={w('checking')}
      >
        {w('check')}
      </Button>
    );
    return error === null || error.correlationId === '' ? (
      <ErrorState title={w('error')} description={refusal(words, error)} action={retry} />
    ) : (
      <ErrorState
        title={w('error')}
        description={refusal(words, error)}
        reference={error.correlationId}
        referenceLabel={word(words, 'cart.reference')}
        referenceCopy={referenceCopy(words)}
        action={retry}
      />
    );
  }
  const status = tracking.data.status;
  const orderNo = tracking.data.orderNo;
  const outcome =
    status === 'PLACED'
      ? 'waiting'
      : status === 'CANCELLED' || status === 'VOIDED'
        ? 'cancelled'
        : 'paid';
  return (
    <div className="grid gap-6">
      {outcome === 'paid' ? (
        <Alert severity="good" title={w('paid.title')}>
          <p>{fill(w('paid.body'), { orderNo })}</p>
        </Alert>
      ) : outcome === 'cancelled' ? (
        <Alert severity="warning" title={w('cancelled.title')}>
          <p>{fill(w('cancelled.body'), { orderNo })}</p>
        </Alert>
      ) : (
        // The button sits under the notice, not in its action slot: a button label does not wrap, and at
        // 360 px with wider text the slot's padding and icon column push the page sideways.
        <div className="grid justify-items-start gap-3">
          <Alert severity="info" title={w('waiting.title')}>
            <p>{fill(w('waiting.body'), { orderNo })}</p>
            {tracking.error === null ? null : (
              <p role="alert" className="font-medium text-critical-fg">
                {refusal(words, tracking.error)}{' '}
                {tracking.error.correlationId === '' ? null : (
                  <RequestReference value={tracking.error.correlationId} words={words} />
                )}
              </p>
            )}
          </Alert>
          <Button
            variant="secondary"
            onClick={() => void tracking.refetch()}
            loading={tracking.isFetching}
            loadingLabel={w('checking')}
          >
            {w('check')}
          </Button>
        </div>
      )}
      <OrderTrackingView tracking={tracking.data} words={words} headingLevel={2} />
      <BackToShop words={words} />
    </div>
  );
}
