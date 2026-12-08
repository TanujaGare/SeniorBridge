import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, post } from './api';

export type Role = 'junior' | 'senior' | 'admin';
export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  branch?: string;
  year?: number;
  isDemo?: boolean;
  unread?: number;
}

export interface Meta {
  categories: { slug: string; name: string }[];
  branches: string[];
  commMethods: string[];
  opportunityTypes: string[];
  goals: { id: string; label: string }[];
  matchWeights: Record<string, number>;
  minMatchScore: number;
  opportunityWeights: Record<string, number>;
  creditRules: Record<string, number>;
  levels: {
    id: string;
    name: string;
    minSessions: number;
    minCredits: number;
    minRating: number;
    minReviews: number;
  }[];
  demoMode: boolean;
}

interface AuthState {
  user: User | null;
  meta: Meta | null;
  ready: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setUser((await api<{ user: User }>('/auth/me')).user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    Promise.all([
      refresh(),
      api<Meta>('/meta')
        .then(setMeta)
        .catch(() => undefined),
    ]).finally(() => setReady(true));
  }, [refresh]);

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => undefined);
    setUser(null);
  }, []);

  return <Ctx.Provider value={{ user, meta, ready, refresh, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

export const categoryName = (meta: Meta | null, slug: string) =>
  meta?.categories.find((c) => c.slug === slug)?.name ?? slug;
