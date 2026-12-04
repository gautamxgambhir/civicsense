import { Redirect } from 'expo-router';
import { useAuth } from '~/components/providers/AuthProvider';

/**
 * The middle tab opens the report flow directly (see TabBar). This route only
 * exists for links that land on /report.
 */
export default function ReportTab() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  return <Redirect href={user ? '/report/new' : { pathname: '/auth/sign-in', params: { next: '/report/new' } }} />;
}
