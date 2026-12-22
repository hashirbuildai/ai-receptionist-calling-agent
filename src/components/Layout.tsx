import { useState, type ReactNode } from 'react';
import { CalendarCheck, Menu, X } from 'lucide-react';
import { BUSINESS_INFO } from '../config';
import type { RoutePath } from '../types';

interface LayoutProps {
  currentPath: RoutePath;
  onNavigate: (path: string) => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ label: string; path: RoutePath }> = [
  { label: 'Home', path: '/' },
  { label: 'Services', path: '/services' },
  { label: 'Check Booking', path: '/check-booking' },
  { label: 'Contact', path: '/contact' },
];

export function Layout({ currentPath, onNavigate, children }: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (path: string) => {
    setMobileMenuOpen(false);
    onNavigate(path);
  };

  const isNavActive = (itemPath: RoutePath) => {
    if (itemPath === '/services') {
      return currentPath === '/services' || currentPath.startsWith('/services/');
    }
    return currentPath === itemPath;
  };

  const showMobileStickyBookBar = currentPath !== '/demo';

  return (
    <div className="min-h-screen flex flex-col bg-[#080C10] text-slate-100 overflow-x-hidden">
      {/* Top Bar Contract: Single wordmark — 4 nav links — 1 primary CTA (NO admin link) */}
      <header className="sticky top-0 z-40 h-14 sm:h-16 border-b border-white/[0.08] bg-[#080C10]/92 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
          <button
            type="button"
            onClick={() => handleNavClick('/')}
            className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white hover:text-teal-300 transition-colors whitespace-nowrap shrink-0 min-h-[44px] flex items-center cursor-pointer"
          >
            {BUSINESS_INFO.name}
          </button>

          <nav
            aria-label="Main navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const active = isNavActive(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => handleNavClick(item.path)}
                  className={`relative min-h-[44px] px-1 flex items-center whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-teal-300' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      className="absolute bottom-2 left-0 right-0 h-[2px] bg-[#14B8A6] rounded-full"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('/demo')}
              className="hidden sm:inline-flex items-center justify-center min-h-[44px] px-5 rounded-lg bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Book Now
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-white/10 text-slate-200 hover:text-white hover:border-white/25 transition-colors cursor-pointer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-b border-white/[0.08] bg-[#0B1117] px-4 py-3 animate-fade-up">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = isNavActive(item.path);
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => handleNavClick(item.path)}
                    className={`min-h-[48px] px-3 rounded-lg text-left text-base font-medium transition-colors flex items-center cursor-pointer ${
                      active
                        ? 'bg-teal-500/10 text-teal-300'
                        : 'text-slate-200 hover:bg-white/[0.04]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => handleNavClick('/demo')}
                className="mt-2 min-h-[48px] w-full rounded-lg bg-[#14B8A6] text-[#041311] font-semibold text-base transition-colors cursor-pointer"
              >
                Book Now
              </button>
            </nav>
          </div>
        )}
      </header>

      <main className={`flex-1 w-full overflow-x-hidden ${showMobileStickyBookBar ? 'pb-20 md:pb-0' : ''}`}>
        {children}
      </main>

      {/* Quiet Footer (includes Check Booking, zero admin link) */}
      <footer className="border-t border-white/[0.08] bg-[#0A0F14] mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
            <div className="sm:col-span-2">
              <div className="font-display text-lg font-semibold text-white mb-2">
                {BUSINESS_INFO.name}
              </div>
              <p className="text-sm text-slate-400 max-w-sm leading-relaxed">
                Luxury hair, skin, bridal, and wellness studio in Gulberg III, Lahore.
                Powered by {BUSINESS_INFO.poweredBy} for instant 24/7 phone and chat
                appointment booking.
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-200 mb-3">Quick Links</h3>
              <ul className="space-y-1">
                {NAV_ITEMS.map((item) => (
                  <li key={item.path}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.path)}
                      className="min-h-[40px] sm:min-h-[36px] text-sm text-slate-400 hover:text-teal-300 transition-colors cursor-pointer"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-200 mb-3">Visit Us</h3>
              <div className="space-y-2 text-sm text-slate-400">
                <p>{BUSINESS_INFO.address}</p>
                <p className="font-mono-tabular">{BUSINESS_INFO.phoneDisplay}</p>
                <p>{BUSINESS_INFO.hours}</p>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-white/[0.06] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
            <p>
              © {new Date().getFullYear()} {BUSINESS_INFO.name}. Powered by{' '}
              {BUSINESS_INFO.poweredBy}.
            </p>
            <p>{BUSINESS_INFO.aiHours}</p>
          </div>
        </div>
      </footer>

      {/* Compact Mobile Sticky Book Now Bar */}
      {showMobileStickyBookBar && (
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 px-3 flex items-center gap-2 border-t border-white/10 bg-[#080C10]/95 backdrop-blur-md">
          <button
            type="button"
            onClick={() => handleNavClick('/check-booking')}
            className="min-h-[44px] px-3.5 rounded-xl border border-white/15 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            My Booking
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('/demo')}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#14B8A6] text-[#041311] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <CalendarCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Book Now</span>
          </button>
        </div>
      )}
    </div>
  );
}
