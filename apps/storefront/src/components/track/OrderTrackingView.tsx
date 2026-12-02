import { CircleCheck, Circle } from 'lucide-react';
import type { components } from '@hakorem/api-client';
import { MoneyDisplay, QuantityDisplay, WeightDisplay, formatDateTime } from '@hakorem/ui';
import { slotDay } from '../checkout/details';
import { fill, word, type Words } from '../../lib/words';

type Tracking = components['schemas']['OrderTracking'];
type Line = components['schemas']['TrackingLine'];

/** A weight is shown to three places, anything counted whole (CR-003); the API's string either way. */
function places(uom: string): 0 | 3 {
  return uom === 'KG' ? 3 : 0;
}

/** The unit after a quantity, one or many, in the shop's words; an unknown unit shows its code. */
function unitWords(words: Words, line: Line): string {
  const one = /^1(\.0+)?$/.test(line.quantity);
  const path = `receipt.${one ? 'uomOne' : 'uomOther'}.${line.uom}`;
  const said = word(words, path);
  return said === path ? line.uom : said;
}

/**
 * An order as its tracking link reads it (`trackOrder`): the API's steps in its own words, each done or
 * not yet, in words and not by colour alone; the delivery's slot, driver and arrival; what was ordered;
 * and the money as the API states it. The final total is the API's, by weight, once known. Nothing here
 * is summed. The API sends no name, phone or address, so none is shown.
 *
 * Used by the tracking link's page (`/track/[token]`, server rendered) and by the card return
 * (`/checkout/return`, in the browser), so it holds no state and no hooks.
 */
export function OrderTrackingView({
  tracking,
  words,
  headingLevel = 1,
}: {
  tracking: Tracking;
  words: Words;
  headingLevel?: 1 | 2;
}) {
  const w = (path: string) => word(words, `track.${path}`);
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  const Sub = headingLevel === 1 ? 'h2' : 'h3';
  const delivery = tracking.delivery;
  const deliveryStatus =
    delivery === null ? null : word(words, `track.deliveryStatus.${delivery.status}`);
  return (
    <article aria-labelledby="track-title" className="grid gap-5">
      <header className="grid gap-1">
        <Heading id="track-title" className="text-2xl font-bold text-balance">
          {fill(w('title'), { orderNo: tracking.orderNo })}
        </Heading>
        <p className="text-fg-muted">
          {fill(w('placedAt'), { when: formatDateTime(tracking.placedAt) })}
        </p>
      </header>

      <section aria-labelledby="track-progress" className="grid gap-2">
        <Sub id="track-progress" className="font-semibold">
          {w('progress')}
        </Sub>
        <ol className="grid gap-2 rounded-lg border border-border bg-surface p-4">
          {tracking.steps.map((step) => (
            <li key={step.status} className="flex items-start gap-2">
              {step.done ? (
                <CircleCheck
                  aria-hidden="true"
                  className="mt-0.5 size-icon-md shrink-0 stroke-good"
                />
              ) : (
                <Circle aria-hidden="true" className="mt-0.5 size-icon-md shrink-0 stroke-slate" />
              )}
              <span className="grid">
                <span className={step.done ? 'font-medium' : 'text-fg-muted'}>{step.label}</span>
                <span className="text-sm text-fg-muted">
                  {step.done
                    ? step.at === null
                      ? w('stepDone')
                      : fill(w('stepAt'), { when: formatDateTime(step.at) })
                    : w('stepNotYet')}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="track-delivery" className="grid gap-2">
        <Sub id="track-delivery" className="font-semibold">
          {tracking.fulfilmentMode === 'DELIVERY' ? w('delivery') : w('collection')}
        </Sub>
        {delivery === null ? null : (
          <div className="grid gap-1 rounded-lg border border-border bg-surface p-4">
            <p>
              {fill(w('slot'), {
                date: slotDay(delivery.slotDate, words),
                from: delivery.slotStartsAt,
                to: delivery.slotEndsAt,
              })}
            </p>
            {deliveryStatus === null || deliveryStatus.startsWith('track.') ? null : (
              <p className="font-medium">{deliveryStatus}</p>
            )}
            {delivery.driverFirstName === null ? null : (
              <p>{fill(w('driver'), { name: delivery.driverFirstName })}</p>
            )}
            {delivery.etaMinutes === null ? null : (
              <p>{fill(w('eta'), { minutes: delivery.etaMinutes })}</p>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="track-lines" className="grid gap-2">
        <Sub id="track-lines" className="font-semibold">
          {w('lines')}
        </Sub>
        <ul className="grid divide-y divide-border rounded-lg border border-border bg-surface">
          {tracking.lines.map((line, index) => (
            <li key={`${line.name}-${index}`} className="grid gap-0.5 p-3">
              <span className="font-medium">{line.name}</span>
              <span className="text-sm text-fg-muted">
                <QuantityDisplay
                  quantity={line.quantity}
                  unit={unitWords(words, line)}
                  places={places(line.uom)}
                />
                {line.weightKg === null ? null : (
                  <>
                    {' · '}
                    {w('lineWeight')} <WeightDisplay kilograms={line.weightKg} />
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="track-money" className="grid gap-2">
        <Sub id="track-money" className="font-semibold">
          {w('money')}
        </Sub>
        <dl className="grid grid-cols-[minmax(0,1fr)_max-content] gap-x-4 gap-y-2 rounded-lg border border-border bg-surface p-4">
          <dt className="text-fg-muted">{w('estimated')}</dt>
          <dd className="text-end">
            <MoneyDisplay pesewas={tracking.estimatedTotalPesewas} />
          </dd>
          {tracking.finalTotalPesewas === null ? (
            <>
              <dt className="text-fg-muted">{w('finalNotYet')}</dt>
              <dd className="text-end">{w('finalPending')}</dd>
            </>
          ) : (
            <>
              <dt className="font-medium">{w('final')}</dt>
              <dd className="text-end">
                <MoneyDisplay pesewas={tracking.finalTotalPesewas} strong />
              </dd>
            </>
          )}
          <dt className="text-fg-muted">{w('paid')}</dt>
          <dd className="text-end">
            <MoneyDisplay pesewas={tracking.paidPesewas} />
          </dd>
        </dl>
      </section>
    </article>
  );
}
