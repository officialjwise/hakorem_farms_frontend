import type { NavKey } from './handle';

/*
 * The back office menu as data: each destination's key, path and the permission it needs, in the order the
 * sidebar shows them. No icons, so the till can read it (the "Back office" button) without downloading the
 * menu's icons; `nav.ts` adds them for the sidebar.
 */

export interface MenuItem {
  key: NavKey;
  path: string;
  /** The permission the destination needs. The item is offered only to users who hold it. */
  permission: string | null;
}

export type NavGroupKey =
  | 'overview'
  | 'selling'
  | 'billing'
  | 'stock'
  | 'livestock'
  | 'processing'
  | 'catalogue'
  | 'business'
  | 'reports'
  | 'people'
  | 'settings';

export interface MenuGroup {
  key: NavGroupKey;
  items: readonly MenuItem[];
}

/** What the dashboard's figures need. Without it the dashboard is not in a person's menu. */
export const DASHBOARD_PERMISSION = 'rpt.dashboard.owner';

export const POS_MENU: MenuItem = { key: 'pos', path: '/pos', permission: 'pos.sale.create' };

/**
 * The back office sidebar, grouped by the job a person is doing (F5b).
 */
export const MENU_GROUPS: readonly MenuGroup[] = [
  {
    key: 'overview',
    items: [
      // Only the Owner's: its figures are the business's money (ADR 0064).
      { key: 'dashboard', path: '/', permission: DASHBOARD_PERMISSION },
      // F6b: what waits on a second person, whichever module asked.
      { key: 'approvals', path: '/approvals', permission: 'iam.approval.read' },
    ],
  },
  {
    key: 'selling',
    items: [
      POS_MENU,
      { key: 'orders', path: '/orders', permission: 'ord.order.read' },
      // F11: picking, dispatch and the runs; and the driver's own run, on a phone.
      {
        key: 'fulfilments',
        path: '/fulfilments',
        permission: 'ord.fulfilment.read',
      },
      { key: 'deliveries', path: '/deliveries', permission: 'del.delivery.read' },
      { key: 'routes', path: '/routes', permission: 'del.route.read' },
      {
        key: 'driverRun',
        path: '/driver',
        permission: 'del.delivery.read.assigned',
      },
      { key: 'rfqs', path: '/rfqs', permission: 'quo.rfq.read' },
      { key: 'quotes', path: '/quotes', permission: 'quo.quote.read' },
      {
        key: 'businessAccounts',
        path: '/business-accounts',
        permission: 'whl.account.read',
      },
      { key: 'registers', path: '/registers', permission: 'pos.register.read' },
    ],
  },
  {
    // F8: what the customer was charged, and what they owe.
    key: 'billing',
    items: [
      {
        key: 'billingDocuments',
        path: '/billing-documents',
        permission: 'bil.document.read',
      },
      { key: 'statements', path: '/statements', permission: 'whl.statement.read' },
      { key: 'ageing', path: '/ageing', permission: 'whl.ageing.read' },
      // Payment reminders (dunning, 2.16.0), with credit control.
      {
        key: 'dunningLevels',
        path: '/dunning-policy',
        permission: 'whl.dunning.read',
      },
      {
        key: 'dunningNotices',
        path: '/dunning-notices',
        permission: 'whl.dunning.read',
      },
    ],
  },
  {
    key: 'stock',
    items: [
      { key: 'stock', path: '/stock', permission: 'inv.stock.read' },
      { key: 'lots', path: '/lots', permission: 'inv.stock.read' },
      {
        key: 'receipts',
        path: '/goods-receipts',
        permission: 'inv.goods_receipt.read',
      },
      {
        key: 'transfers',
        path: '/stock-transfers',
        permission: 'inv.transfer.read',
      },
      {
        key: 'adjustments',
        path: '/stock-adjustments',
        permission: 'inv.adjustment.read',
      },
      {
        key: 'stockTakes',
        path: '/stock-takes',
        permission: 'inv.stock_take.read',
      },
      { key: 'movements', path: '/movements', permission: 'inv.movement.read' },
    ],
  },
  {
    // F6: the animals themselves and what happens to them, then turning them into meat.
    key: 'livestock',
    items: [
      { key: 'animals', path: '/animals', permission: 'liv.animal.read' },
      { key: 'weights', path: '/weights', permission: 'liv.weight.read' },
      {
        key: 'healthEvents',
        path: '/health-events',
        permission: 'liv.health.read',
      },
      { key: 'breeding', path: '/breeding', permission: 'liv.breeding.read' },
      { key: 'mortality', path: '/mortality', permission: 'liv.mortality.read' },
      {
        key: 'reportDeath',
        path: '/report-death',
        permission: 'liv.mortality.report',
      },
      { key: 'feed', path: '/feed', permission: 'liv.feed.read' },
    ],
  },
  {
    key: 'processing',
    items: [
      {
        key: 'processingOrders',
        path: '/processing-orders',
        permission: 'prc.order.read',
      },
      {
        key: 'yieldStandards',
        path: '/yield-standards',
        permission: 'prc.yield_standard.read',
      },
    ],
  },
  {
    key: 'catalogue',
    items: [
      { key: 'products', path: '/products', permission: 'mdm.product.read' },
      // Printed from products, so beside them (the owner, 2026-12-03: the Farm hand then starts on Weights).
      { key: 'labels', path: '/labels', permission: 'mdm.product.read' },
      { key: 'categories', path: '/categories', permission: 'mdm.category.read' },
      { key: 'units', path: '/units', permission: 'mdm.product.read' },
      { key: 'species', path: '/species', permission: 'mdm.species.read' },
      {
        key: 'priceLists',
        path: '/price-lists',
        permission: 'mdm.price_list.read',
      },
    ],
  },
  {
    key: 'business',
    items: [
      { key: 'branches', path: '/branches', permission: 'mdm.branch.read' },
      { key: 'suppliers', path: '/suppliers', permission: 'mdm.supplier.read' },
      {
        key: 'purchaseOrders',
        path: '/purchase-orders',
        permission: 'pur.purchase_order.read',
      },
      {
        key: 'supplierInvoices',
        path: '/supplier-invoices',
        permission: 'pur.supplier_invoice.read',
      },
      {
        key: 'supplierPayments',
        path: '/supplier-payments',
        permission: 'pur.supplier_payment.read',
      },
    ],
  },
  {
    key: 'reports',
    items: [
      { key: 'reports', path: '/reports', permission: 'rpt.report.read' },
      {
        key: 'reportSchedules',
        path: '/reports/schedules',
        permission: 'rpt.schedule.read',
      },
      {
        key: 'accountingExports',
        path: '/accounting-exports',
        permission: 'api.accounting_export.read',
      },
      {
        key: 'exceptions',
        path: '/exceptions',
        permission: 'rpt.exceptions.read',
      },
      {
        key: 'reconciliation',
        path: '/reconciliation',
        permission: 'pay.reconciliation.read',
      },
    ],
  },
  {
    key: 'people',
    items: [
      { key: 'users', path: '/users', permission: 'iam.user.read' },
      { key: 'roles', path: '/roles', permission: 'iam.role.read' },
      {
        key: 'sessions',
        path: '/sessions',
        permission: 'iam.session.read',
      },
      { key: 'audit', path: '/audit', permission: 'aud.audit.read' },
      {
        key: 'integrations',
        path: '/integrations',
        permission: 'api.integration.read',
      },
    ],
  },
  {
    key: 'settings',
    items: [{ key: 'settings', path: '/settings', permission: null }],
  },
];

type Can = (permission: string) => boolean;

/** The menu as one person sees it: only the destinations their permissions open, in sidebar order. */
export function menuFor(can: Can): MenuItem[] {
  return MENU_GROUPS.flatMap((group) =>
    group.items.filter((item) => item.permission === null || can(item.permission)),
  );
}

/**
 * Where a person starts (the owner, 2026-12-03; ADR 0064): the first page of their own menu. The Owner's is
 * the dashboard, a Cashier's the till's sale screen, a Driver's today's run. Settings needs no permission,
 * so every signed-in person has a first page.
 */
export function firstPage(can: Can): string {
  return menuFor(can)[0]?.path ?? '/settings';
}

/** The first page of a person's menu in the back office itself, the till left out: the till's "Back office". */
export function firstBackOfficePage(can: Can): string {
  return menuFor(can).find((item) => item.key !== 'pos')?.path ?? '/settings';
}
