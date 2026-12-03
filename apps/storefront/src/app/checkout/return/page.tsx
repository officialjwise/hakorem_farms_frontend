import type { Metadata } from 'next';
import { CardReturn } from '../../../components/checkout/CardReturn';
import { getT, getWords } from '../../../i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT('storefront');
  return {
    title: t('meta.cardReturnTitle'),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

/**
 * Where the card provider sends the customer back (contract 2.53.0, CR-065): the shop's fixed
 * `/checkout/return`. The address carries nothing of the farm's (Paystack's own `reference` and `trxref`
 * are ignored), so the order is the one this tab kept when it was placed, read in the browser.
 */
export default async function CardReturnPage() {
  const [t, words] = await Promise.all([
    getT('storefront'),
    getWords('checkout', 'track', 'receipt', 'refusals', 'cart'),
  ]);
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-6 px-4 py-6">
      <h1 className="text-3xl font-bold">{t('checkout.return.title')}</h1>
      <CardReturn words={words} />
    </div>
  );
}
