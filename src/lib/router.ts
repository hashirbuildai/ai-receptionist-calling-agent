import { useCallback, useEffect, useState } from 'react';
import type { RoutePath } from '../types';

const VALID_ROUTES: RoutePath[] = ['/', '/demo', '/services', '/contact', '/admin'];

function normalizePath(rawPath: string): RoutePath {
  const cleaned = rawPath.replace(/\/+$/, '') || '/';
  if (VALID_ROUTES.includes(cleaned as RoutePath)) {
    return cleaned as RoutePath;
  }
  return '/';
}

export function useRouter() {
  const [path, setPath] = useState<RoutePath>(() =>
    typeof window !== 'undefined' ? normalizePath(window.location.pathname) : '/'
  );

  useEffect(() => {
    const handlePopState = () => {
      setPath(normalizePath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to: RoutePath) => {
    if (typeof window === 'undefined') return;
    const next = normalizePath(to);
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    setPath(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return { path, navigate };
}
