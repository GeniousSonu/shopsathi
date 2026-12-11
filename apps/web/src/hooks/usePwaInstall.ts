import { useEffect, useState } from 'react';
import {
  getInstallStatus,
  promptInstall,
  subscribeToInstallStatus,
  type InstallStatus,
  type PromptOutcome,
} from '../lib/pwaInstall';

export interface UsePwaInstall extends InstallStatus {
  install: () => Promise<PromptOutcome>;
}

export function usePwaInstall(): UsePwaInstall {
  const [status, setStatus] = useState<InstallStatus>(() => getInstallStatus());

  useEffect(() => {
    // `beforeinstallprompt` may have fired before this component mounted, so read the
    // current state again on mount rather than waiting for another event.
    setStatus(getInstallStatus());
    return subscribeToInstallStatus(setStatus);
  }, []);

  return { ...status, install: promptInstall };
}
