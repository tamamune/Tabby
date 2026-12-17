import React from 'react';
import { createRoot } from 'react-dom/client';
import cssText from '@/styles/globals.css?inline';
import { NotchOverlay } from './NotchOverlay';

const HOST_ID = 'tabby-extension-root';

function mountTabbyNotch(): void {
  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.remove();
  }

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.cssText =
    'all: initial; display: block; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647; pointer-events: none;';
  document.documentElement.appendChild(host);

  const shadowRoot = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = cssText;
  shadowRoot.appendChild(styleEl);

  const mountPoint = document.createElement('div');
  shadowRoot.appendChild(mountPoint);

  createRoot(mountPoint).render(
    <React.StrictMode>
      <NotchOverlay />
    </React.StrictMode>,
  );
}

mountTabbyNotch();
