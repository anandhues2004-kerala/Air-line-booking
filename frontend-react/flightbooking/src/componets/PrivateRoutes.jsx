import { Navigate } from "react-router-dom";
import { useAuth } from "./Authprovider";

export default function PrivateRoutes({ children, adminOnly = false }) {
  const { isAuthenticated, isStaff } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (adminOnly && !isStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
}
