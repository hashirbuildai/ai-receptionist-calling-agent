import { useCallback, useEffect, useState } from 'react';
import type { RoutePath } from '../types';

const STATIC_ROUTES: RoutePath[] = [
  '/',
  '/demo',
  '/services',
  '/check-booking',
  '/contact',
  '/admin',
];

export interface RouteState {
  path: RoutePath;
  payBookingId: string | null;
  serviceSlug: string | null;
  preselectedServiceSlug: string | null;
}

function parseLocation(rawPath: string, rawSearch: string): RouteState {
  const cleaned = rawPath.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(rawSearch);
  const preselected = params.get('service');

  if (cleaned.startsWith('/pay/')) {
    const id = decodeURIComponent(cleaned.slice('/pay/'.length)).trim();
    if (id) {
      return {
        path: `/pay/${id}` as RoutePath,
        payBookingId: id,
        serviceSlug: null,
        preselectedServiceSlug: null,
      };
    }
  }

  if (cleaned.startsWith('/services/')) {
    const slug = decodeURIComponent(cleaned.slice('/services/'.length)).trim();
    if (slug) {
      return {
        path: `/services/${slug}` as RoutePath,
        payBookingId: null,
        serviceSlug: slug,
        preselectedServiceSlug: null,
      };
    }
  }

  if (STATIC_ROUTES.includes(cleaned as RoutePath)) {
    return {
      path: cleaned as RoutePath,
      payBookingId: null,
      serviceSlug: null,
      preselectedServiceSlug: cleaned === '/demo' && preselected ? preselected : null,
    };
  }

  return {
    path: '/',
    payBookingId: null,
    serviceSlug: null,
    preselectedServiceSlug: null,
  };
}

export function useRouter() {
  const [routeState, setRouteState] = useState<RouteState>(() =>
    typeof window !== 'undefined'
      ? parseLocation(window.location.pathname, window.location.search)
      : {
          path: '/',
          payBookingId: null,
          serviceSlug: null,
          preselectedServiceSlug: null,
        }
  );

  useEffect(() => {
    const handlePopState = () => {
      setRouteState(parseLocation(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to: RoutePath | string) => {
    if (typeof window === 'undefined') return;
    const [rawPath, rawQuery = ''] = to.split('?');
    const search = rawQuery ? `?${rawQuery}` : '';
    const next = parseLocation(rawPath, search);
    const fullUrl = `${next.path}${search}`;
    if (`${window.location.pathname}${window.location.search}` !== fullUrl) {
      window.history.pushState({}, '', fullUrl);
    }
    setRouteState(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return {
    ...routeState,
    navigate,
  };
}
