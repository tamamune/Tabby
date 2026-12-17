import { useEffect, useState } from 'react';
import type { ThemeMode } from '@/types';

const getSystemPrefersDark = (): boolean => {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

/**
 * ThemeMode（system / light / dark）を実効テーマ（light / dark）に解決する。
 */
export function useTheme(themeMode: ThemeMode): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState<boolean>(getSystemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const onChange = (event: MediaQueryListEvent) => {
      setSystemDark(event.matches);
    };

    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  if (themeMode === 'system') {
    return systemDark ? 'dark' : 'light';
  }
  return themeMode;
}
