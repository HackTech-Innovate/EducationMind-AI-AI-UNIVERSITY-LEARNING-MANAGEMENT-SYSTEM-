import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, tokenStore } from "@/lib/api";
import type { AuthResponse, Role, User } from "@/types";

export interface RegisterPayload {
  role: Exclude<Role, "admin">;
  full_name: string;
  email: string;
  password: string;
  department?: string;
  university_name?: string;
  course?: string;
  semester?: number;
  enrollment_number?: string;
  designation?: string;
  employee_id?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Deduplicate /auth/me across React StrictMode double-mounts and repeated calls.
let meRequest: Promise<User> | null = null;

function fetchCurrentUser(): Promise<User> {
  if (meRequest) return meRequest;
  const request = api.get<User>("/auth/me").finally(() => {
    if (meRequest === request) meRequest = null;
  });
  meRequest = request;
  return request;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(() =>
    tokenStore.access ? (tokenStore.user as User | null) : null,
  );
  // A cached user lets the workspace paint immediately; /auth/me still revalidates in the background.
  const [loading, setLoading] = useState(() => Boolean(tokenStore.access && !tokenStore.user));
  const queryClient = useQueryClient();

  const persist = useCallback((next: User) => {
    setUserState(next);
    tokenStore.saveUser(next);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!tokenStore.access) {
      setUserState(null);
      return;
    }
    try {
      const me = await fetchCurrentUser();
      persist(me);
    } catch {
      tokenStore.clear();
      setUserState(null);
    }
  }, [persist]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!tokenStore.access) {
        if (active) {
          setUserState(null);
          setLoading(false);
        }
        return;
      }
      try {
        const me = await fetchCurrentUser();
        if (active) persist(me);
      } catch {
        tokenStore.clear();
        if (active) setUserState(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [persist]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.post<AuthResponse>("/auth/login", { email, password });
      tokenStore.save(data.access_token, data.refresh_token, data.user);
      setUserState(data.user);
      queryClient.clear();
      return data.user;
    },
    [queryClient],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const data = await api.post<AuthResponse>("/auth/register", payload);
      tokenStore.save(data.access_token, data.refresh_token, data.user);
      setUserState(data.user);
      queryClient.clear();
      return data.user;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      /* stateless logout — clear locally regardless */
    }
    tokenStore.clear();
    setUserState(null);
    queryClient.clear();
    window.location.assign("/login");
  }, [queryClient]);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, refreshUser, setUser: persist }),
    [user, loading, login, register, logout, refreshUser, persist],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
