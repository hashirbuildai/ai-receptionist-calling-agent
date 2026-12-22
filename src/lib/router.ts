import { useCallback, useEffect, useState } from 'react';
import type { RoutePath } from '../types';

const STATIC_ROUTES: RoutePath[] = ['/', '/demo', '/services', '/contact', '/admin'];

function normalizePath(rawPath: string): { path: RoutePath; payBookingId: string | null } {
  const cleaned = rawPath.replace(/\/+$/, '') || '/';
  if (cleaned.startsWith('/pay/')) {
    const id = decodeURIComponent(cleaned.slice('/pay/'.length)).trim();
    if (id) {
      return { path: `/pay/${id}` as RoutePath, payBookingId: id };
    }
  }
  if (STATIC_ROUTES.includes(cleaned as RoutePath)) {
    return { path: cleaned as RoutePath, payBookingId: null };
  }
  return { path: '/', payBookingId: null };
}

export function useRouter() {
  const [routeState, setRouteState] = useState<{ path: RoutePath; payBookingId: string | null }>(
    () =>
      typeof window !== 'undefined'
        ? normalizePath(window.location.pathname)
        : { path: '/', payBookingId: null }
  );

  useEffect(() => {
    const handlePopState = () => {
      setRouteState(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to: RoutePath | string) => {
    if (typeof window === 'undefined') return;
    const next = normalizePath(to);
    if (window.location.pathname !== next.path) {
      window.history.pushState({}, '', next.path);
    }
    setRouteState(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return {
    path: routeState.path,
    payBookingId: routeState.payBookingId,
    navigate,
  };
}
