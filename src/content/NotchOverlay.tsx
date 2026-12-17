import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { useTabbyConfig } from '@/hooks/useTabbyConfig';
import { useTheme } from '@/hooks/useTheme';
import { fetchCurrentWindowId } from '@/services/bridge';
import {
  getOverlayStateForWindow,
  onOverlayStateChangedForWindow,
  saveOverlayStateForWindow,
} from '@/services/storage';
import type { MainTabId } from '@/types';

const checkIsFullscreen = (): boolean => {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
};

class OverlayErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full items-center justify-center p-4 text-xs text-rose-500">
          パネルの描画中にエラーが発生しました。
        </div>
      );
    }
    return this.props.children;
  }
}

export const NotchOverlay: React.FC = () => {
  const { config } = useTabbyConfig();
  const resolvedTheme = useTheme(config.theme);
  const { notch } = config;

  const [windowId, setWindowId] = useState<number | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTabId>('bookmarks');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(checkIsFullscreen);
  const hoverCloseTimerRef = useRef<number | null>(null);

  const openPanel = useCallback(() => {
    setIsOpen(true);
    if (windowId !== null) {
      void saveOverlayStateForWindow(windowId, { isOpen: true });
    }
  }, [windowId]);

  const closePanel = useCallback(() => {
    setIsOpen(false);
    if (windowId !== null) {
      void saveOverlayStateForWindow(windowId, { isOpen: false });
    }
  }, [windowId]);

  const handleTabChange = useCallback(
    (tab: MainTabId) => {
      setActiveTab(tab);
      if (windowId !== null) {
        void saveOverlayStateForWindow(windowId, { activeTab: tab });
      }
    },
    [windowId],
  );

  // 自タブの windowId を取得（別ウィンドウへ移動した場合も追従）
  useEffect(() => {
    let active = true;
    const resolveWindowId = () => {
      fetchCurrentWindowId()
        .then((id) => {
          if (active && id !== null) setWindowId(id);
        })
        .catch(() => {});
    };

    resolveWindowId();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') resolveWindowId();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // 同一ウィンドウ内のタブ間でのみ開閉・選択タブ状態を同期
  useEffect(() => {
    if (windowId === null) return;
    let active = true;

    getOverlayStateForWindow(windowId)
      .then((state) => {
        if (!active) return;
        setIsOpen(state.isOpen);
        setActiveTab(state.activeTab);
      })
      .catch(() => {});

    const unsub = onOverlayStateChangedForWindow(windowId, (state) => {
      if (!active) return;
      setIsOpen(state.isOpen);
      setActiveTab(state.activeTab);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [windowId]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(checkIsFullscreen());
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    };
  }, []);

  // Esc キーおよびパネル外クリックで閉じる
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePanel();
      }
    };

    const onPointerDown = (e: MouseEvent) => {
      const path = e.composedPath();
      const insideTabby = path.some(
        (el) => el instanceof HTMLElement && el.id === 'tabby-extension-root',
      );
      if (!insideTabby) {
        closePanel();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown, true);
    };
  }, [isOpen, closePanel]);

  const clearHoverTimer = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  };

  const handleMouseEnter = () => {
    if (notch.trigger !== 'hover') return;
    clearHoverTimer();
    openPanel();
  };

  const handleMouseLeave = () => {
    if (notch.trigger !== 'hover') return;
    clearHoverTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      closePanel();
    }, 250);
  };

  if (isFullscreen && notch.hideInFullscreen) {
    return null;
  }

  return (
    <div className={`tabby-root ${resolvedTheme === 'dark' ? 'dark' : ''}`}>
      {/* Liquid Glass 屈折用 SVG フィルター */}
      <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }} aria-hidden="true">
        <filter id="tabby-liquid-refraction" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.008 0.012"
            numOctaves={2}
            seed={4}
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation={2} result="soft" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="soft"
            scale={14}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>

      {/* クリックモード時の背景バックドロップ */}
      {isOpen && notch.trigger === 'click' && (
        <div
          onClick={closePanel}
          aria-hidden="true"
          style={{ position: 'fixed', inset: 0, zIndex: 2147483645, pointerEvents: 'auto' }}
          className="bg-black/20 backdrop-blur-[2px] transition-opacity"
        />
      )}

      {/* 左端常駐 Liquid Mint ノッチ */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            if (notch.trigger === 'click') {
              openPanel();
            }
          }}
          onMouseEnter={handleMouseEnter}
          aria-label="Tabby パネルを開く"
          title="Tabby"
          style={{
            position: 'fixed',
            left: 0,
            top: `${notch.verticalPosition}%`,
            transform: 'translateY(-50%)',
            opacity: notch.opacity,
            zIndex: 2147483646,
            pointerEvents: 'auto',
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className="lg-notch-mint flex h-16 w-6 cursor-pointer items-center justify-center rounded-r-2xl text-[#007D77] transition-all duration-200 hover:w-7 dark:text-[#63E6E2]"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      )}

      {/* Liquid Mint スライドオーバーレイパネル */}
      <aside
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          width: `${notch.panelWidth}px`,
          maxWidth: '92vw',
          height: '100vh',
          zIndex: 2147483647,
          pointerEvents: isOpen ? 'auto' : 'none',
          transform: isOpen ? 'translateX(0)' : 'translateX(-100%)',
          transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="lg-panel-mint transition-transform duration-300"
      >
        {isOpen && (
          <OverlayErrorBoundary>
            <AppShell
              mode="overlay"
              initialTab={activeTab}
              onTabChange={handleTabChange}
              onClose={closePanel}
            />
          </OverlayErrorBoundary>
        )}
      </aside>
    </div>
  );
};
