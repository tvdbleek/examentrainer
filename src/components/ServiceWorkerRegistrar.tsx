'use client';

import { WifiOff } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { IS_STATIC_EXPORT, withBasePath } from '@/lib/staticConfig';

function collectWarmableUrls(): string[] {
  if (typeof window === 'undefined') return [];
  const origin = window.location.origin;
  const urls = new Set<string>([
    new URL(withBasePath('/'), origin).href,
    new URL(withBasePath('/manifest.json'), origin).href,
    new URL(
      IS_STATIC_EXPORT ? withBasePath('/exams-bundle.json') : '/api/exams',
      origin
    ).href,
  ]);

  if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
    const entries = performance.getEntriesByType('resource');
    for (const entry of entries) {
      try {
        const parsed = new URL(entry.name, origin);
        if (parsed.origin !== origin) continue;
        if (
          parsed.pathname.includes('/_next/static/') ||
          parsed.pathname.includes('/icons/') ||
          parsed.pathname.includes('/exam-assets/')
        ) {
          urls.add(parsed.href);
        }
      } catch {
        // Ignore malformed resource entry names
      }
    }
  }

  return Array.from(urls);
}

function sendWarmMessage(target: ServiceWorker | null | undefined) {
  if (!target) return;
  const urls = collectWarmableUrls();
  if (urls.length === 0) return;
  try {
    target.postMessage({ type: 'WARM_URLS', urls });
  } catch {
    // Ignore postMessage errors if worker state changed mid-call
  }
}

export function ServiceWorkerRegistrar() {
  const [isOffline, setIsOffline] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateOnlineState = () => {
      setIsOffline(
        typeof navigator !== 'undefined' && navigator.onLine === false
      );
    };

    updateOnlineState();
    window.addEventListener('online', updateOnlineState);
    window.addEventListener('offline', updateOnlineState);

    return () => {
      window.removeEventListener('online', updateOnlineState);
      window.removeEventListener('offline', updateOnlineState);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let cancelled = false;
    const swUrl = withBasePath('/sw.js');
    const scope = withBasePath('/');

    const handleControllerChange = () => {
      if (cancelled) return;
      sendWarmMessage(navigator.serviceWorker.controller);
    };

    navigator.serviceWorker.addEventListener(
      'controllerchange',
      handleControllerChange
    );

    const registerAndWarm = async () => {
      try {
        const registration = await navigator.serviceWorker.register(swUrl, {
          scope,
        });
        if (cancelled) return;
        const readyReg = await navigator.serviceWorker.ready;
        if (cancelled) return;
        sendWarmMessage(
          readyReg.active ??
            registration.active ??
            navigator.serviceWorker.controller
        );
      } catch {
        // Ignore registration failures in unsupported or restricted contexts
      }
    };

    void registerAndWarm();

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        handleControllerChange
      );
    };
  }, []);

  if (!isOffline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-status-badge"
      className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-full border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 shadow-lg dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-100"
    >
      <WifiOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
      <span>Offline modus &mdash; gecachete examens actief</span>
    </div>
  );
}

export default ServiceWorkerRegistrar;
