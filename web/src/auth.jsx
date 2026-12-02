import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api } from "./api.js";
import { Spinner } from "./components.jsx";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, account: null, clubs: [] });

  const refresh = useCallback(async () => {
    try {
      const data = await api("/api/auth/me");
      setState({ loading: false, account: data.account, clubs: data.clubs ?? [] });
      return data;
    } catch {
      setState({ loading: false, account: null, clubs: [] });
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
    const onExpired = () => setState({ loading: false, account: null, clubs: [] });
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, [refresh]);

  const login = useCallback(
    async (studentId, password) => {
      const data = await api("/api/auth/login", { method: "POST", body: { studentId, password } });
      await refresh();
      return data;
    },
    [refresh]
  );

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" });
    setState({ loading: false, account: null, clubs: [] });
  }, []);

  const value = useMemo(() => {
    const account = state.account;
    const clubs = state.clubs;
    const isSuperAdmin = account?.role === "super_admin";
    const adminClubs = clubs.filter((club) => club.role === "admin");
    return {
      loading: state.loading,
      account,
      clubs,
      isSuperAdmin,
      adminClubs,
      isClubAdmin: adminClubs.length > 0,
      canAdmin: isSuperAdmin || adminClubs.length > 0,
      login,
      logout,
      refresh
    };
  }, [state, login, logout, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function RequireAuth({ children, allowMustChange = false }) {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) {
    return (
      <div className="center-screen">
        <Spinner label="正在加载……" />
      </div>
    );
  }
  if (!auth.account) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (auth.account.mustChangePassword && !allowMustChange) {
    return <Navigate to="/change-password" replace />;
  }
  return children;
}
