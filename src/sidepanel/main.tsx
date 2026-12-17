import React from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from '@/components/AppShell';
import '@/styles/globals.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <div className="h-screen w-full overflow-hidden">
        <AppShell mode="sidepanel" />
      </div>
    </React.StrictMode>,
  );
}
