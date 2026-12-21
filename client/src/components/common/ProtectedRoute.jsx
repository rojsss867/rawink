import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { PageLoader } from './States';
import AccessDenied from '../../pages/AccessDeniedPage';

/**
 * <ProtectedRoute>                 → must be logged in
 * <ProtectedRoute minRole="admin"> → must also have at least that role (backend enforces the same rules)
 */
export default function ProtectedRoute({ minRole, children }) {
  const { user, loading, hasRole } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (minRole && !hasRole(minRole)) return <AccessDenied needed={minRole} />;
  return children;
}
