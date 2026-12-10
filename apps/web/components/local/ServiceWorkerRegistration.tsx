'use client';

import { useEffect } from 'react';

export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';
    if (process.env.NODE_ENV !== 'production') {
      // A previous static preview can leave cache-first CSS active on this origin.
      // Remove only this app's worker and asset caches during development.
      const scope = new URL(`${basePath}/`, window.location.origin).href;
      navigator.serviceWorker.getRegistrations().then(async (registrations) => {
        const own = registrations.filter((registration) => registration.scope === scope);
        if (!own.length) return;
        await Promise.all(own.map((registration) => registration.unregister()));
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith('task-manager-local-')).map((key) => caches.delete(key)));
        if (navigator.serviceWorker.controller) window.location.reload();
      }).catch((error) => console.warn('[local-pwa] development cache cleanup failed', error));
      return;
    }
    navigator.serviceWorker.register(`${basePath}/sw.js`, { scope: `${basePath}/`, updateViaCache: 'none' }).catch((error) => {
      console.warn('[local-pwa] service worker registration failed', error);
    });
  }, []);

  return null;
}
