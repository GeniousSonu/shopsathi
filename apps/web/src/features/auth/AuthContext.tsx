import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { authRepo } from '../../data/repos/authRepo';
import type { LocalBusiness, LocalOrganization, LocalSession } from '../../lib/db';

interface AuthContextValue {
  session: LocalSession | null;
  organization: LocalOrganization | null;
  business: LocalBusiness | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<LocalSession | null>(null);
  const [organization, setOrganization] = useState<LocalOrganization | null>(null);
  const [business, setBusiness] = useState<LocalBusiness | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = async () => {
    setLoading(true);
    try {
      const current = await authRepo.getCurrentSession();
      setSession(current);
      if (current) {
        const [org, biz] = await Promise.all([
          authRepo.getActiveOrganization(current.orgId),
          authRepo.getActiveBusiness(current.activeBusinessId),
        ]);
        setOrganization(org);
        setBusiness(biz);
      } else {
        setOrganization(null);
        setBusiness(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshSession();
  }, []);

  const logout = async () => {
    await authRepo.logout();
    setSession(null);
    setOrganization(null);
    setBusiness(null);
  };

  return (
    <AuthContext.Provider
      value={{ session, organization, business, loading, refreshSession, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
