import { useEffect, useState } from 'react';
import {
  applyUpdate,
  checkForUpdates,
  getUpdateState,
  subscribeToUpdates,
  type UpdateState,
} from '../lib/appUpdate';

export interface UseAppUpdate extends UpdateState {
  check: () => Promise<void>;
  apply: () => Promise<void>;
}

export function useAppUpdate(): UseAppUpdate {
  const [state, setState] = useState<UpdateState>(() => getUpdateState());

  useEffect(() => {
    setState(getUpdateState());
    return subscribeToUpdates(setState);
  }, []);

  return {
    ...state,
    check: () => checkForUpdates(true),
    apply: applyUpdate,
  };
}
