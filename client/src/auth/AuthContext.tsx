import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { apiUrl } from "../utils/api";

export interface AuthUser {
  id: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  linkedMethods: {
    email: boolean;
    google: boolean;
    github: boolean;
  };
  createdAt: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  csrfToken: string;
  providers: { email: boolean; google: boolean; github: boolean };
  loading: boolean;
  loginModalOpen: boolean;
  openLoginModal: () => void;
  closeLoginModal: () => void;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [providers, setProviders] = useState({ email: true, google: false, github: false });
  const [loading, setLoading] = useState(true);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/api/auth/me"), { credentials: "include" });
      if (res.ok) {
        const data = (await res.json()) as {
          user: AuthUser | null;
          csrfToken: string;
          providers: { email: boolean; google: boolean; github: boolean };
        };
        setUser(data.user ?? null);
        setCsrfToken(data.csrfToken ?? "");
        if (data.providers) setProviders(data.providers);
      }
    } catch {
      // keep guest mode if offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const apiFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (!headers.has("Content-Type") && init.body) {
        headers.set("Content-Type", "application/json");
      }
      if (csrfToken) {
        headers.set("X-CSRF-Token", csrfToken);
      }
      return fetch(apiUrl(path), {
        ...init,
        headers,
        credentials: "include",
      });
    },
    [csrfToken]
  );

  const logout = useCallback(async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    await refreshAuth();
  }, [apiFetch, refreshAuth]);

  return (
    <AuthContext.Provider
      value={{
        user,
        csrfToken,
        providers,
        loading,
        loginModalOpen,
        openLoginModal: () => setLoginModalOpen(true),
        closeLoginModal: () => setLoginModalOpen(false),
        refreshAuth,
        logout,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
