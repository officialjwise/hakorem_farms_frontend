import { afterEach, describe, expect, it } from 'vitest';
import { cardOrderFrom, orderPlacedBy, rememberCardOrder } from './cardOrder';

const TOKEN = 'trk_EXAMPLE-tracking-link-not-a-real-token-0001';
const ORDER = { orderNo: 'SO-2026-DDW-004216', trackingToken: TOKEN };
const kept = () => window.sessionStorage.getItem('hk_card_order');

afterEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe('the card order kept across the visit to the card page (CR-065)', () => {
  it('keeps the order number and its tracking token in session storage only', () => {
    rememberCardOrder(ORDER);
    expect(cardOrderFrom(kept())).toEqual(ORDER);
    expect(window.localStorage.length).toBe(0);
  });

  it('keeps nothing for a token that is not of the API’s shape', () => {
    rememberCardOrder({ orderNo: 'SO-1', trackingToken: 'trk_short' });
    expect(kept()).toBeNull();
  });

  it('reads only the shape it writes', () => {
    expect(cardOrderFrom(null)).toBeNull();
    expect(cardOrderFrom('not json')).toBeNull();
    expect(cardOrderFrom('null')).toBeNull();
    expect(cardOrderFrom(JSON.stringify({ orderNo: '', trackingToken: TOKEN }))).toBeNull();
    expect(cardOrderFrom(JSON.stringify({ orderNo: 'SO-1', trackingToken: 'x' }))).toBeNull();
    expect(cardOrderFrom(JSON.stringify({ orderNo: 4, trackingToken: TOKEN }))).toBeNull();
  });
});

describe('the order a card 503 placed (2.53.0, CR-065)', () => {
  const detail = (code: string, value?: string) => ({
    field: null,
    code,
    message: '',
    ...(value === undefined ? {} : { value }),
  });

  it('is named by ORDER_NO and TRACKING_TOKEN in details', () => {
    expect(
      orderPlacedBy([detail('ORDER_NO', 'SO-2026-DDW-004216'), detail('TRACKING_TOKEN', TOKEN)]),
    ).toEqual(ORDER);
  });

  it('is none when the 503 placed nothing (empty details)', () => {
    expect(orderPlacedBy([])).toBeNull();
  });

  it('is none when either value is missing, empty or the token is not of its shape', () => {
    expect(orderPlacedBy([detail('ORDER_NO', 'SO-1')])).toBeNull();
    expect(orderPlacedBy([detail('TRACKING_TOKEN', TOKEN)])).toBeNull();
    expect(orderPlacedBy([detail('ORDER_NO'), detail('TRACKING_TOKEN', TOKEN)])).toBeNull();
    expect(orderPlacedBy([detail('ORDER_NO', ''), detail('TRACKING_TOKEN', TOKEN)])).toBeNull();
    expect(
      orderPlacedBy([detail('ORDER_NO', 'SO-1'), detail('TRACKING_TOKEN', 'trk_x')]),
    ).toBeNull();
  });
});

describe('a new card request', () => {
  it('drops the order kept before it', async () => {
    const { forgetCardOrder } = await import('./cardOrder');
    rememberCardOrder(ORDER);
    forgetCardOrder();
    expect(kept()).toBeNull();
  });
});
