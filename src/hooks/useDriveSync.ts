import { useCallback, useEffect, useState } from 'react';
import {
  connectDrive,
  createDriveBackup,
  disconnectDrive,
  dismissDriveWizard,
  importRemoteConfig,
  listDriveBackups,
  listRemoteConfigs,
  restoreDriveBackup,
  syncDriveNow,
} from '@/services/bridge';
import { DEFAULT_DRIVE_STATE, getDriveState, onDriveStateChanged } from '@/services/storage';
import type { DriveSyncState } from '@/types';

export function useDriveSync() {
  const [state, setState] = useState<DriveSyncState>(DEFAULT_DRIVE_STATE);

  useEffect(() => {
    let active = true;
    getDriveState()
      .then((loaded) => {
        if (active) setState(loaded);
      })
      .catch(() => {});

    const unsub = onDriveStateChanged((next) => {
      if (active) setState(next);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const connect = useCallback(async (oauthClientId?: string) => {
    return connectDrive(oauthClientId);
  }, []);

  const disconnect = useCallback(async () => {
    await disconnectDrive();
  }, []);

  const syncNow = useCallback(async () => {
    await syncDriveNow();
  }, []);

  return {
    state,
    connect,
    disconnect,
    syncNow,
    listRemoteConfigs,
    importRemoteConfig,
    listBackups: listDriveBackups,
    createBackup: createDriveBackup,
    restoreBackup: restoreDriveBackup,
    dismissWizard: dismissDriveWizard,
  };
}
