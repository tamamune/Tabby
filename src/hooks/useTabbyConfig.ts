import { useCallback, useEffect, useState } from 'react';
import {
  getConfig,
  mergeConfig,
  onConfigChanged,
  updateConfig as persistConfig,
  updateNotchConfig as persistNotchConfig,
} from '@/services/storage';
import type { NotchConfig, TabbyConfig, ThemeMode } from '@/types';

export function useTabbyConfig() {
  const [config, setConfig] = useState<TabbyConfig>(() => mergeConfig());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    getConfig()
      .then((loaded) => {
        if (active) {
          setConfig(loaded);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setIsLoading(false);
        }
      });

    const unsubscribe = onConfigChanged((next) => {
      if (active) {
        setConfig(next);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const updateConfig = useCallback(
    async (updater: Partial<TabbyConfig> | ((prev: TabbyConfig) => TabbyConfig)) => {
      const next = await persistConfig(updater);
      setConfig(next);
      return next;
    },
    [],
  );

  const updateNotchConfig = useCallback(async (patch: Partial<NotchConfig>) => {
    const next = await persistNotchConfig(patch);
    setConfig(next);
    return next;
  }, []);

  const setTheme = useCallback(
    async (theme: ThemeMode) => {
      return updateConfig({ theme });
    },
    [updateConfig],
  );

  return {
    config,
    isLoading,
    updateConfig,
    updateNotchConfig,
    setTheme,
  };
}
