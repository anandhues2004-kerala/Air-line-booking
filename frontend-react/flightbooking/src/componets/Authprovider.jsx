import { createContext, useContext, useMemo, useState } from "react";
import axiosInstance, {
  clearAuthTokens,
  getAccessToken,
  getStoredUser,
  setAuthTokens,
} from "../axiosinstance";

const AuthContext = createContext(null);

export function Authprovider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(false);

  const isAuthenticated = Boolean(getAccessToken() && user);
  const isStaff = Boolean(user?.is_staff);

  const login = async (credentials) => {
    setLoading(true);
    try {
      const res = await axiosInstance.post("/auth/login/", credentials);
      const data = res.data;

      setAuthTokens({
        access: data.access,
        refresh: data.refresh,
        username: data.username ?? credentials.username,
        user_id: data.user_id ?? null,
        is_staff: data.is_staff ?? false,
      });

      const nextUser = getStoredUser();
      setUser(nextUser);
      return data;
    } finally {
      setLoading(false);
    }
  };

  const register = async (payload) => {
    setLoading(true);
    try {
      const res = await axiosInstance.post("/auth/register/", payload);
      return res.data;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    clearAuthTokens();
    setUser(null);
  };

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated,
      isStaff,
      login,
      register,
      logout,
    }),
    [user, loading, isAuthenticated, isStaff]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside Authprovider");
  }
  return ctx;
}

export default Authprovider;
