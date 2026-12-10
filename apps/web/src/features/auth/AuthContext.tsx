import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  BRAND,
  DEFAULT_GRACE_DAYS,
  DEFAULT_TRIAL_DAYS,
  type AccessEvaluation,
} from '@tillivo/shared';
import { authRepo } from '../../data/repos/authRepo';
import {
  getCachedAccessEvaluation,
  getCachedSupportContact,
  startSilentSyncLifecycle,
  subscribeAuthSync,
} from '../../data/sync/silentSync';
import { scheduleOcrAssetPrefetch } from '../../device/ocrClient';
import { startProactiveSessionManager } from '../../lib/supabase';
import { getLocalPasskeyDescriptor, getLockTimeoutMinutes } from '../../lib/passkey';
import { LockScreen } from './LockScreen';
import type { LocalBusiness, LocalOrganization, LocalSession } from '../../lib/db';

interface AuthContextValue {
  session: LocalSession | null;
  organization: LocalOrganization | null;
  business: LocalBusiness | null;
  accessEvaluation: AccessEvaluation;
  supportContact: string;
  loading: boolean;
  locked: boolean;
  lockApp: () => void;
  unlockApp: () => void;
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
  const [locked, setLocked] = useState(false);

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
    const stopProactive = startProactiveSessionManager();
    const stopSync = startSilentSyncLifecycle();

    let hiddenAt: number | null = null;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAt !== null) {
        const mins = getLockTimeoutMinutes();
        if (mins > 0 && getLocalPasskeyDescriptor() && Date.now() - hiddenAt >= mins * 60_000) {
          setLocked(true);
        }
        hiddenAt = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      stopProactive();
      stopSync();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [sessionUserId, sessionOrgId]);

  const logout = async () => {
    await authRepo.logout();
    setLocked(false);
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
        locked,
        lockApp: () => setLocked(true),
        unlockApp: () => setLocked(false),
        refreshSession,
        logout,
      }}
    >
      {children}
      {session && locked && (
        <LockScreen
          displayName={session.displayName}
          shopName={business?.name ?? organization?.name ?? BRAND.name}
          onUnlocked={() => setLocked(false)}
          onFallbackPassword={logout}
        />
      )}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
