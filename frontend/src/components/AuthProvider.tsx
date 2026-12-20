"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { fetchCurrentUser, loginUser, registerResident } from "@/lib/api";
import type { User } from "@/lib/types";

const TOKEN_STORAGE_KEY = "gramasevai_access_token";

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (phoneNumber: string, password: string) => Promise<User>;
  register: (payload: {
    name: string;
    phone_number: string;
    password: string;
    organization_slug?: string;
  }) => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(async () => {
      const storedToken =
        typeof window !== "undefined" ? localStorage.getItem(TOKEN_STORAGE_KEY) : null;
      if (!storedToken) {
        if (!cancelled) setIsLoading(false);
        return;
      }

      try {
        const me = await fetchCurrentUser(storedToken);
        if (!cancelled) {
          setToken(storedToken);
          setUser(me);
        }
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const persistAuth = useCallback((accessToken: string, authedUser: User) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
    setToken(accessToken);
    setUser(authedUser);
  }, []);

  const login = useCallback(
    async (phoneNumber: string, password: string) => {
      const response = await loginUser({ phone_number: phoneNumber, password });
      persistAuth(response.access_token, response.user);
      return response.user;
    },
    [persistAuth]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      phone_number: string;
      password: string;
      organization_slug?: string;
    }) => {
      const response = await registerResident(payload);
      persistAuth(response.access_token, response.user);
      return response.user;
    },
    [persistAuth]
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, token, isLoading, login, register, logout }),
    [user, token, isLoading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
