import {
  BookOpenCheck,
  Cable,
  ArrowLeftRight,
  Banknote,
  Beef,
  HeartCrack,
  HeartPulse,
  Percent,
  Scale,
  Syringe,
  Wheat,
  BadgeCent,
  BellRing,
  MailCheck,
  BookText,
  Receipt,
  ChartColumn,
  Boxes,
  Building,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileSignature,
  FileText,
  FolderTree,
  History,
  Hourglass,
  Inbox,
  LayoutDashboard,
  Stamp,
  MonitorSmartphone,
  PackagePlus,
  PawPrint,
  Printer,
  Ruler,
  ScanBarcode,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBasket,
  SlidersHorizontal,
  Store,
  Tag,
  Truck,
  Users,
  type LucideIcon,
  PackageCheck,
  Route as RouteIcon,
  Smartphone,
} from 'lucide-react';
import type { NavKey } from './handle';
import { MENU_GROUPS, POS_MENU, type MenuItem, type NavGroupKey } from './menu';

export type { NavGroupKey } from './menu';

export interface NavItem extends MenuItem {
  icon: LucideIcon;
}

export interface NavGroup {
  key: NavGroupKey;
  items: readonly NavItem[];
}

/** Each menu destination's icon. The order and the permissions are `menu.ts`'s. */
const ICONS: Partial<Record<NavKey, LucideIcon>> = {
  pos: ScanBarcode,
  dashboard: LayoutDashboard,
  approvals: Stamp,
  orders: ShoppingBasket,
  fulfilments: PackageCheck,
  deliveries: Truck,
  routes: RouteIcon,
  driverRun: Smartphone,
  rfqs: Inbox,
  quotes: FileSignature,
  businessAccounts: Building,
  registers: Store,
  billingDocuments: Receipt,
  statements: BookText,
  ageing: Hourglass,
  dunningLevels: BellRing,
  dunningNotices: MailCheck,
  stock: Boxes,
  lots: CalendarClock,
  receipts: PackagePlus,
  transfers: ArrowLeftRight,
  adjustments: SlidersHorizontal,
  stockTakes: ClipboardCheck,
  movements: History,
  labels: Printer,
  animals: PawPrint,
  weights: Scale,
  healthEvents: Syringe,
  breeding: HeartPulse,
  mortality: HeartCrack,
  reportDeath: HeartCrack,
  feed: Wheat,
  processingOrders: Beef,
  yieldStandards: Percent,
  products: Tag,
  categories: FolderTree,
  units: Ruler,
  species: PawPrint,
  priceLists: BadgeCent,
  branches: Building2,
  suppliers: Truck,
  purchaseOrders: ClipboardList,
  supplierInvoices: FileText,
  supplierPayments: Banknote,
  reports: ChartColumn,
  reportSchedules: CalendarClock,
  accountingExports: BookOpenCheck,
  exceptions: ShieldAlert,
  reconciliation: Scale,
  users: Users,
  roles: ShieldCheck,
  sessions: MonitorSmartphone,
  audit: ScrollText,
  integrations: Cable,
  settings: Settings,
};

function withIcon(item: MenuItem): NavItem {
  const icon = ICONS[item.key];
  if (icon === undefined) throw new Error(`The menu item ${item.key} has no icon in nav.ts.`);
  return { ...item, icon };
}

export const POS_NAV: NavItem = withIcon(POS_MENU);

/** The back office sidebar, grouped by the job a person is doing (F5b), each item with its icon. */
export const BACK_OFFICE_GROUPS: readonly NavGroup[] = MENU_GROUPS.map((group) => ({
  key: group.key,
  items: group.items.map(withIcon),
}));

/** Every sidebar destination in one list, in sidebar order. */
export const BACK_OFFICE_NAV: readonly NavItem[] = BACK_OFFICE_GROUPS.flatMap((group) =>
  group.items.filter((item) => item.key !== 'pos'),
);
