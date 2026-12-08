import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_GRACE_DAYS, DEFAULT_TRIAL_DAYS, type AccessEvaluation } from '@tillivo/shared';
import { authRepo } from '../../data/repos/authRepo';
import {
  getCachedAccessEvaluation,
  getCachedSupportContact,
  startSilentSyncLifecycle,
  subscribeAuthSync,
} from '../../data/sync/silentSync';
import { scheduleOcrAssetPrefetch } from '../../device/ocrClient';
import type { LocalBusiness, LocalOrganization, LocalSession } from '../../lib/db';

interface AuthContextValue {
  session: LocalSession | null;
  organization: LocalOrganization | null;
  business: LocalBusiness | null;
  accessEvaluation: AccessEvaluation;
  supportContact: string;
  loading: boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const DEFAULT_ACCESS: AccessEvaluation = {
  state: 'full',
  daysLeft: DEFAULT_TRIAL_DAYS,
  graceDaysLeft: DEFAULT_GRACE_DAYS,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<LocalSession | null>(null);
  const [organization, setOrganization] = useState<LocalOrganization | null>(null);
  const [business, setBusiness] = useState<LocalBusiness | null>(null);
  const [accessEvaluation, setAccessEvaluation] = useState<AccessEvaluation>(DEFAULT_ACCESS);
  const [supportContact, setSupportContact] = useState('support@tillivo.in');
  const [loading, setLoading] = useState(true);

  const refreshSession = async () => {
    setLoading(true);
    try {
      const current = await authRepo.getCurrentSession();
      setSession(current);
      if (current) {
        const [org, biz, access, contact] = await Promise.all([
          authRepo.getActiveOrganization(current.orgId),
          authRepo.getActiveBusiness(current.activeBusinessId),
          getCachedAccessEvaluation(current.orgId),
          getCachedSupportContact(current.orgId),
        ]);
        setOrganization(org);
        setBusiness(biz);
        setAccessEvaluation(access);
        setSupportContact(contact);
      } else {
        setOrganization(null);
        setBusiness(null);
        setAccessEvaluation(DEFAULT_ACCESS);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshSession();
  }, []);

  useEffect(() => {
    const unsub = subscribeAuthSync((msg) => {
      if (msg.type === 'logout' || msg.type === 'login') {
        void refreshSession();
      } else if (msg.type === 'data_updated' && session?.orgId === msg.orgId) {
        void getCachedAccessEvaluation(msg.orgId).then(setAccessEvaluation);
      }
    });
    return unsub;
  }, [session?.orgId]);

  const sessionUserId = session?.userId;
  const sessionOrgId = session?.orgId;
  useEffect(() => {
    if (!sessionUserId || !sessionOrgId) return;
    if (localStorage.getItem('tillivo.labelReader.enabled') !== 'false') {
      scheduleOcrAssetPrefetch();
    }
    return startSilentSyncLifecycle();
  }, [sessionUserId, sessionOrgId]);

  const logout = async () => {
    await authRepo.logout();
    setSession(null);
    setOrganization(null);
    setBusiness(null);
    setAccessEvaluation(DEFAULT_ACCESS);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        organization,
        business,
        accessEvaluation,
        supportContact,
        loading,
        refreshSession,
        logout,
      }}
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
