import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@hakorem/ui';
import { LoadFailed } from '../../../components/LoadFailed';
import { OrderTrackingView } from '../../../components/track/OrderTrackingView';
import { getT, getWords } from '../../../i18n/server';
import { load } from '../../../lib/api';
import { isTrackingToken } from '../../../lib/trackingToken';

interface Props {
  params: Promise<{ token: string }>;
}

/** Rendered for each request and never kept by a shared cache: the answer is one customer's order. */
export const dynamic = 'force-dynamic';

/**
 * An order's tracking link: never indexed, never followed, and the link is not sent on as a referrer to
 * any page it opens (next.config.ts sends the same as headers).
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('storefront');
  return {
    title: t('meta.trackTitle'),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

/**
 * The order's tracking link (`trackOrder`), as the tracking SMS sends it: `<shop address>/track/<token>`
 * (contract 2.41.0). The token is the only key and the only thing this page sends, and only when it has the
 * API's shape (`trk_` and 43 base64url characters); anything else is answered as the server answers every
 * dead link, 404, without a request. A server read, so it shows on a slow phone with no script. A public
 * page: there is no permission-denied state beyond the one 404 answer.
 */
export default async function TrackOrderPage({ params }: Props) {
  const { token } = await params;
  const [t, words, tracking] = await Promise.all([
    getT('storefront'),
    getWords('track', 'receipt', 'checkout'),
    isTrackingToken(token) ? load('trackOrder', { path: { token } }) : null,
  ]);
  if (tracking === null || (!tracking.ok && tracking.error.status === 404)) {
    return (
      <div className="mx-auto grid max-w-3xl gap-3 px-4 py-8">
        <h1 className="text-3xl font-bold text-balance">{t('track.notFoundTitle')}</h1>
        <p className="max-w-prose">{t('track.notFoundBody')}</p>
        <div>
          <Button asChild variant="secondary">
            <Link href="/">{t('notFound.home')}</Link>
          </Button>
        </div>
      </div>
    );
  }
  if (!tracking.ok) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <LoadFailed
          error={tracking.error}
          title={t('track.errorTitle')}
          retryHref={`/track/${encodeURIComponent(token)}`}
          t={t}
        />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <OrderTrackingView tracking={tracking.data} words={words} />
    </div>
  );
}
