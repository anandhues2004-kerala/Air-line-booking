import { Navigate } from "react-router-dom";
import { useAuth } from "./Authprovider";

export default function Publicroutes({ children }) {
  const { isAuthenticated, isStaff } = useAuth();

  if (isAuthenticated) {
    return <Navigate to={isStaff ? "/admin/dashboard" : "/dashboard"} replace />;
  }

  return children;
}
