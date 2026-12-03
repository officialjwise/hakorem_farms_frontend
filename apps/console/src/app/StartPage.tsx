import { Navigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { firstPage } from '../routing/menu';
import { lazyScreen } from './LazyScreen';

const dashboard = lazyScreen(() =>
  import('../dashboard/DashboardScreen').then((m) => m.DashboardScreen),
);

/**
 * The address every sign-in, the name in the sidebar and "Back to the start page" lead to (ADR 0064). The
 * Owner's start is the dashboard; everyone else goes on to the first page of their own menu (a Cashier to
 * the till's sale screen, a Driver to today's run), so nobody starts the day on a refusal. Only a person who
 * may see the dashboard downloads it.
 */
export function StartPage() {
  const auth = useAuth();
  const start = firstPage(auth.can);
  return start === '/' ? dashboard : <Navigate to={start} replace />;
}
