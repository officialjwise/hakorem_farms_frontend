/**
 * The card order this tab placed, kept across the visit to the card provider's page (contract 2.53.0,
 * CR-065): Paystack sends the customer back to the shop's fixed `/checkout/return`, which carries nothing
 * of the farm's, and the shop reads the order with `trackOrder` using the tracking token `placeOrder`
 * answered. So the order's number and that token are kept in this tab's session storage, which the same
 * tab keeps while it is on Paystack's page and back.
 *
 * - **Written** when a card order is placed: with its card page (201), or without it (503
 *   `PAYMENT_PROVIDER_UNAVAILABLE`, which since 2.53.0 names the order in `details`).
 * - **Only these two values.** The token reads the order's progress and nothing else: no name, phone or
 *   address (the contract). It never goes in an address, a log or local storage.
 * - **One order.** Placing another card order replaces it. Session storage ends with the tab; a customer
 *   who comes back on another device uses the tracking SMS link (the contract says the same).
 *
 * Storage can be refused (a private window): then nothing is kept, and the return page says how to find
 * the order instead.
 */

import { useSyncExternalStore } from 'react';
import type { ApiErrorDetail, components } from '@hakorem/api-client';
import { isTrackingToken } from './trackingToken';

const STORAGE_KEY = 'hk_card_order';

export interface CardOrder {
  orderNo: string;
  trackingToken: string;
}

const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function read(): string | null {
  try {
    return storage()?.getItem(STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The kept order in a stored value, if it is one of the shape this module writes; otherwise null. */
export function cardOrderFrom(raw: string | null): CardOrder | null {
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const r = parsed as Record<string, unknown>;
  const orderNo = r['orderNo'];
  const trackingToken = r['trackingToken'];
  if (typeof orderNo !== 'string' || orderNo === '' || typeof trackingToken !== 'string')
    return null;
  return isTrackingToken(trackingToken) ? { orderNo, trackingToken } : null;
}

export function rememberCardOrder(order: CardOrder): void {
  if (!isTrackingToken(order.trackingToken)) return;
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(order));
  } catch {
    // Refused: the return page says how to find the order instead.
  }
  for (const listener of listeners) listener();
}

/** Drops the kept order: a new card request is about to place another. */
export function forgetCardOrder(): void {
  try {
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was kept.
  }
  for (const listener of listeners) listener();
}

/**
 * The order a 503 `PAYMENT_PROVIDER_UNAVAILABLE` placed, from its `details` (2.53.0, CR-065):
 * `{ code: ORDER_NO, value }` and `{ code: TRACKING_TOKEN, value }`. Null when the 503 placed nothing
 * (empty `details`) or a value is missing or not of its shape.
 */
export function orderPlacedBy(details: readonly ApiErrorDetail[]): CardOrder | null {
  const value = (code: string): string | null => {
    // The 503's details are `ErrorDetailWithValue` (the contract's `ErrorWithValues`).
    const detail = details.find((d) => d.code === code) as
      Partial<components['schemas']['ErrorDetailWithValue']> | undefined;
    return typeof detail?.value === 'string' && detail.value !== '' ? detail.value : null;
  };
  const orderNo = value('ORDER_NO');
  const trackingToken = value('TRACKING_TOKEN');
  if (orderNo === null || trackingToken === null || !isTrackingToken(trackingToken)) return null;
  return { orderNo, trackingToken };
}

/** The card order kept in this tab, or null. Null on the server and before hydration. */
export function useKeptCardOrder(): { order: CardOrder | null; read: boolean } {
  const raw = useSyncExternalStore(subscribe, read, () => undefined);
  return raw === undefined
    ? { order: null, read: false }
    : { order: cardOrderFrom(raw), read: true };
}
