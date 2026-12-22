import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ADMIN_PASSWORD, APPS_SCRIPT_TEMPLATE, MEDIA_ASSETS } from '../config';
import { formatCurrency, formatReadableDate, getOffsetDateISO } from '../data/seed';
import { formatPkr } from '../lib/jazzcash';
import { getVoiceRuntimeStatus } from '../lib/voice';
import type { CrmStore } from '../store/crmStore';
import type {
  AppointmentStatus,
  SheetSyncStatus,
  ServiceItem,
} from '../types';

interface AdminPageProps {
  store: CrmStore;
  onNavigate: (path: string) => void;
}

type AdminTab = 'appointments' | 'payments' | 'customers' | 'calls' | 'services' | 'settings';

const SESSION_KEY = 'noordesk_admin_auth_v1';

const STATUS_OPTIONS: AppointmentStatus[] = [
  'Pending Payment',
  'Confirmed',
  'Completed',
  'Cancelled',
  'No-Show',
];

function statusTextColor(status: AppointmentStatus): string {
  switch (status) {
    case 'Pending Payment':
      return 'text-amber-300';
    case 'Confirmed':
      return 'text-teal-300';
    case 'Completed':
      return 'text-emerald-300';
    case 'Cancelled':
      return 'text-rose-300';
    case 'No-Show':
      return 'text-slate-300';
  }
}

function syncLabel(status: SheetSyncStatus): { text: string; color: string } {
  switch (status) {
    case 'synced':
      return { text: 'Synced', color: 'text-teal-300' };
    case 'failed':
      return { text: 'Sync failed', color: 'text-rose-300' };
    case 'not_configured':
      return { text: 'URL not set', color: 'text-amber-300' };
    case 'local_only':
      return { text: 'Seed / local', color: 'text-slate-400' };
  }
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function AdminPage({ store, onNavigate }: AdminPageProps) {
  const [authenticated, setAuthenticated] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(SESSION_KEY) === 'true';
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState<AdminTab>('appointments');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'teal' | 'amber' | 'rose' } | null>(null);
  const [expandedCallId, setExpandedCallId] = useState<string | null>(null);

  const [editingService, setEditingService] = useState<ServiceItem | null>(null);
  const [newSlotInput, setNewSlotInput] = useState('');
  const [serviceFormOpen, setServiceFormOpen] = useState(false);

  const [webAppUrlInput, setWebAppUrlInput] = useState(store.sheetSettings.webAppUrl);
  const [sheetUrlInput, setSheetUrlInput] = useState(store.sheetSettings.sheetUrl);
  const [copiedScript, setCopiedScript] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const showToast = (text: string, tone: 'teal' | 'amber' | 'rose' = 'teal') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 4000);
  };

  const handleLogin = (event: FormEvent) => {
    event.preventDefault();
    if (password === ADMIN_PASSWORD) {
      window.sessionStorage.setItem(SESSION_KEY, 'true');
      setAuthenticated(true);
      setLoginError('');
      setPassword('');
    } else {
      setLoginError('Wrong password. Please try again.');
    }
  };

  const handleLogout = () => {
    window.sessionStorage.removeItem(SESSION_KEY);
    setAuthenticated(false);
  };

  const todayISO = getOffsetDateISO(0);
  const stats = useMemo(() => {
    const todayBookings = store.appointments.filter(
      (a) => a.date === todayISO && a.status !== 'Cancelled'
    ).length;
    const revenueEstimate = store.appointments
      .filter((a) => a.status === 'Confirmed' || a.status === 'Completed')
      .reduce((sum, a) => sum + Number(a.price || 0), 0);
    const pendingPaymentsTotalPkr = store.payments
      .filter((p) => p.status === 'Pending')
      .reduce((sum, p) => sum + Number(p.pendingAmountPkr || 0), 0);
    const paidAdvanceTotalPkr = store.payments
      .filter((p) => p.status === 'Paid')
      .reduce((sum, p) => sum + Number(p.amountPaidPkr || 0), 0);

    return {
      todayBookings,
      totalCustomers: store.customers.length,
      callsHandled: store.callLogs.length,
      revenueEstimate,
      pendingPaymentsTotalPkr,
      paidAdvanceTotalPkr,
    };
  }, [store.appointments, store.callLogs.length, store.customers.length, store.payments, todayISO]);

  const query = search.trim().toLowerCase();

  const filteredAppointments = useMemo(() => {
    return store.appointments.filter((apt) => {
      if (statusFilter !== 'all' && apt.status !== statusFilter) return false;
      if (!query) return true;
      return (
        apt.bookingId.toLowerCase().includes(query) ||
        apt.customerName.toLowerCase().includes(query) ||
        apt.phone.toLowerCase().includes(query) ||
        apt.serviceName.toLowerCase().includes(query)
      );
    });
  }, [query, statusFilter, store.appointments]);

  const filteredPayments = useMemo(() => {
    if (!query) return store.payments;
    return store.payments.filter(
      (p) =>
        p.bookingId.toLowerCase().includes(query) ||
        p.customerName.toLowerCase().includes(query) ||
        p.phone.toLowerCase().includes(query) ||
        p.txnId.toLowerCase().includes(query) ||
        p.method.toLowerCase().includes(query)
    );
  }, [query, store.payments]);

  const filteredCustomers = useMemo(() => {
    if (!query) return store.customers;
    return store.customers.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.phone.toLowerCase().includes(query) ||
        (c.notes || '').toLowerCase().includes(query)
    );
  }, [query, store.customers]);

  const filteredCalls = useMemo(() => {
    if (!query) return store.callLogs;
    return store.callLogs.filter(
      (c) =>
        c.callerName.toLowerCase().includes(query) ||
        c.callerPhone.toLowerCase().includes(query) ||
        (c.bookingId || '').toLowerCase().includes(query) ||
        (c.serviceRequested || '').toLowerCase().includes(query) ||
        (c.reminderNote || '').toLowerCase().includes(query)
    );
  }, [query, store.callLogs]);

  const handleRetrySync = async (appointmentId: string) => {
    setSyncingId(appointmentId);
    const res = await store.retrySyncAppointment(appointmentId);
    setSyncingId(null);
    if (res.status === 'synced') {
      showToast('Synced to Google Sheets.', 'teal');
    } else if (res.status === 'not_configured') {
      showToast('Add your Google Sheets Web App URL in Settings first.', 'amber');
    } else {
      showToast(res.message, 'rose');
    }
  };

  const openNewService = () => {
    setEditingService({
      id: `srv-${Date.now()}`,
      slug: '',
      name: '',
      category: 'Salon',
      description: '',
      durationMins: 45,
      price: 50,
      currency: 'USD',
      availableSlots: ['10:00 AM', '12:00 PM', '03:00 PM', '05:00 PM'],
      active: true,
      imageUrl: MEDIA_ASSETS.salonStudio,
    });
    setNewSlotInput('');
    setServiceFormOpen(true);
  };

  const openEditService = (srv: ServiceItem) => {
    setEditingService({ ...srv, availableSlots: [...srv.availableSlots] });
    setNewSlotInput('');
    setServiceFormOpen(true);
  };

  const handleAddSlot = () => {
    const cleaned = newSlotInput.trim().toUpperCase();
    if (!cleaned || !editingService) return;
    if (editingService.availableSlots.includes(cleaned)) {
      setNewSlotInput('');
      return;
    }
    setEditingService({
      ...editingService,
      availableSlots: [...editingService.availableSlots, cleaned],
    });
    setNewSlotInput('');
  };

  const handleRemoveSlot = (slot: string) => {
    if (!editingService) return;
    setEditingService({
      ...editingService,
      availableSlots: editingService.availableSlots.filter((s) => s !== slot),
    });
  };

  const handleSaveService = (event: FormEvent) => {
    event.preventDefault();
    if (!editingService || !editingService.name.trim()) {
      showToast('Please enter a service name.', 'rose');
      return;
    }
    store.saveService({
      ...editingService,
      name: editingService.name.trim(),
      description: editingService.description.trim() || 'Available for phone booking.',
      availableSlots:
        editingService.availableSlots.length > 0
          ? editingService.availableSlots
          : ['10:00 AM', '02:00 PM', '05:00 PM'],
    });
    setServiceFormOpen(false);
    setEditingService(null);
    showToast('Service saved. Live Call Demo & Services page updated.', 'teal');
  };

  const handleSaveSettings = (event: FormEvent) => {
    event.preventDefault();
    store.updateSheetSettings({
      webAppUrl: webAppUrlInput,
      sheetUrl: sheetUrlInput,
    });
    showToast('Google Sheets settings saved.', 'teal');
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      showToast('Could not copy automatically. Please select the text manually.', 'amber');
    }
  };

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#080C10] text-slate-100 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 sm:p-8">
          <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-teal-500/10 border border-teal-500/30 text-teal-300 mb-5">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-white mb-1">
            Owner CRM Login
          </h1>
          <p className="text-sm text-slate-400 mb-6">
            Enter your admin password to view appointments, payments, customers, call logs,
            and service timings.
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <label className="block">
              <span className="block text-sm font-medium text-slate-200 mb-1.5">
                Password
              </span>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  className="w-full min-h-[48px] pl-4 pr-12 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 inline-flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </label>

            {loginError && (
              <p role="alert" className="text-sm text-rose-300">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base transition-colors cursor-pointer"
            >
              Sign In
            </button>
          </form>

          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="mt-5 min-h-[44px] w-full rounded-xl text-sm text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            ← Back to Website
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080C10] text-slate-100 overflow-x-hidden">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#080C10]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="font-display text-lg font-semibold text-white hover:text-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              NoorDesk
            </button>
            <span className="text-slate-600" aria-hidden="true">
              /
            </span>
            <span className="text-sm font-medium text-slate-300 truncate">
              CRM Dashboard
            </span>
          </div>

          <div className="flex items-center gap-2">
            {store.sheetSettings.sheetUrl ? (
              <a
                href={store.sheetSettings.sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                <span>Open Google Sheet</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTab('settings');
                  showToast('Paste your Google Sheet link in Settings to enable direct launch.', 'amber');
                }}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-[#D4AF37]/50 text-[#E5C158] hover:bg-[#D4AF37]/10 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                <span>Open Google Sheet</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-white/10 text-slate-300 hover:text-white hover:border-white/25 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {toast && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 animate-fade-up ${
              toast.tone === 'teal'
                ? 'border-teal-500/40 bg-teal-500/10 text-teal-200'
                : toast.tone === 'amber'
                  ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-amber-100'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 opacity-80 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Stats Row including Pending Payments */}
        <section
          aria-label="Key metrics"
          className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4"
        >
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-slate-400">Today Bookings</p>
            <p className="font-display text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-1">
              {stats.todayBookings}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-slate-400">Total Customers</p>
            <p className="font-display text-2xl sm:text-3xl font-semibold text-white tabular-nums mt-1">
              {stats.totalCustomers}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-slate-400">Calls Handled</p>
            <p className="font-display text-2xl sm:text-3xl font-semibold text-teal-300 tabular-nums mt-1">
              {stats.callsHandled}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-slate-400">Pending Payments</p>
            <p className="font-display text-2xl sm:text-3xl font-semibold text-amber-300 tabular-nums mt-1">
              {formatPkr(stats.pendingPaymentsTotalPkr)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-4 sm:p-5 col-span-2 lg:col-span-1">
            <p className="text-xs sm:text-sm text-slate-400">Revenue Estimate</p>
            <p className="font-display text-2xl sm:text-3xl font-semibold text-[#D4AF37] tabular-nums mt-1">
              {formatCurrency(stats.revenueEstimate)}
            </p>
          </div>
        </section>

        {/* Tabs + Search */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div
            className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0E141B] border border-white/[0.08]"
            role="tablist"
            aria-label="CRM sections"
          >
            {(
              [
                { id: 'appointments', label: `Appointments (${store.appointments.length})` },
                { id: 'payments', label: `Payments (${store.payments.length})` },
                { id: 'customers', label: `Customers (${store.customers.length})` },
                { id: 'calls', label: `Call Logs (${store.callLogs.length})` },
                { id: 'services', label: 'Services' },
                { id: 'settings', label: 'Sheets & Settings' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => {
                  setTab(item.id);
                  setSearch('');
                }}
                className={`min-h-[44px] px-3.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-[#14B8A6] text-[#041311]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {(tab === 'appointments' ||
            tab === 'payments' ||
            tab === 'customers' ||
            tab === 'calls') && (
            <div className="relative w-full lg:w-72">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, ID, JC-..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#0E141B] border border-white/10 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Tab: Appointments */}
        {tab === 'appointments' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', ...STATUS_OPTIONS] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-medium border transition-colors cursor-pointer ${
                    statusFilter === status
                      ? 'border-teal-400 bg-teal-500/15 text-teal-200'
                      : 'border-white/10 bg-[#0E141B] text-slate-300 hover:border-white/25'
                  }`}
                >
                  {status === 'all' ? 'All Statuses' : status}
                </button>
              ))}
            </div>

            {filteredAppointments.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-10 text-center">
                <p className="text-slate-300 mb-3">No appointments match your filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                  }}
                  className="min-h-[44px] px-5 rounded-xl border border-white/15 text-sm text-white hover:border-white/35 cursor-pointer"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {filteredAppointments.map((apt) => {
                    const sync = syncLabel(apt.sheetSyncStatus);
                    return (
                      <article
                        key={apt.id}
                        className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono-tabular text-xs text-[#D4AF37]">
                              {apt.bookingId} · {apt.source}
                            </div>
                            <h3 className="text-base font-semibold text-white mt-0.5">
                              {apt.customerName}
                            </h3>
                            <p className="font-mono-tabular text-sm text-slate-400">
                              {apt.phone}
                            </p>
                          </div>
                          <span className="font-mono-tabular text-sm font-semibold text-white">
                            {formatCurrency(apt.price)}
                          </span>
                        </div>

                        <div className="text-sm text-slate-300 border-y border-white/[0.06] py-2.5">
                          <span className="text-white font-medium">{apt.serviceName}</span>
                          <span className="text-slate-500"> · </span>
                          <span>
                            {formatReadableDate(apt.date)}, {apt.time}
                          </span>
                          <div className={`text-xs mt-1 ${sync.color}`}>
                            Sheets: {sync.text}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Change status for ${apt.bookingId}`}
                            value={apt.status}
                            onChange={(e) => {
                              const nextStatus = e.target.value as AppointmentStatus;
                              store.updateAppointmentStatus(apt.id, nextStatus);
                              showToast(`${apt.bookingId} marked as ${nextStatus}.`);
                            }}
                            className={`flex-1 min-w-[140px] min-h-[44px] px-3 rounded-xl bg-[#080C10] border border-white/15 text-base font-medium ${statusTextColor(
                              apt.status
                            )}`}
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt} className="text-white">
                                {opt}
                              </option>
                            ))}
                          </select>

                          {apt.status === 'Pending Payment' && (
                            <button
                              type="button"
                              onClick={() => onNavigate(`/pay/${apt.bookingId}`)}
                              className="inline-flex items-center justify-center gap-1 min-h-[44px] px-3 rounded-xl bg-[#D4AF37] text-[#110E05] text-xs font-semibold cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Pay</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={syncingId === apt.id}
                            onClick={() => void handleRetrySync(apt.id)}
                            className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-white/15 text-teal-300 hover:border-teal-400 shrink-0 cursor-pointer disabled:opacity-50"
                            aria-label={`Sync ${apt.bookingId} to Google Sheets`}
                          >
                            <RefreshCw
                              className={`w-4 h-4 ${syncingId === apt.id ? 'animate-spin' : ''}`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              store.deleteAppointment(apt.id);
                              showToast(`Removed ${apt.bookingId}.`, 'amber');
                            }}
                            className="inline-flex items-center justify-center w-11 h-11 rounded-xl border border-white/15 text-slate-400 hover:text-rose-300 hover:border-rose-400/50 shrink-0 cursor-pointer"
                            aria-label={`Delete ${apt.bookingId}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="hidden md:block rounded-2xl border border-white/[0.08] bg-[#0E141B] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                          <th className="py-3.5 px-4">ID</th>
                          <th className="py-3.5 px-4">Client</th>
                          <th className="py-3.5 px-4">Service</th>
                          <th className="py-3.5 px-4">Date &amp; Time</th>
                          <th className="py-3.5 px-4 text-right">Price</th>
                          <th className="py-3.5 px-4">Sheets</th>
                          <th className="py-3.5 px-4">Status</th>
                          <th className="py-3.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {filteredAppointments.map((apt) => {
                          const sync = syncLabel(apt.sheetSyncStatus);
                          return (
                            <tr key={apt.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 px-4 font-mono-tabular text-[#D4AF37] whitespace-nowrap">
                                {apt.bookingId}
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-medium text-white">
                                  {apt.customerName}
                                </div>
                                <div className="font-mono-tabular text-xs text-slate-400">
                                  {apt.phone}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-slate-200">
                                <div>{apt.serviceName}</div>
                                <div className="text-xs text-slate-400">{apt.source}</div>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap text-slate-200">
                                <div>{formatReadableDate(apt.date)}</div>
                                <div className="font-mono-tabular text-xs text-slate-400">
                                  {apt.time}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono-tabular text-white whitespace-nowrap">
                                {formatCurrency(apt.price)}
                              </td>
                              <td
                                className={`py-3 px-4 text-xs font-medium whitespace-nowrap ${sync.color}`}
                              >
                                {sync.text}
                              </td>
                              <td className="py-3 px-4">
                                <select
                                  aria-label={`Status for ${apt.bookingId}`}
                                  value={apt.status}
                                  onChange={(e) => {
                                    const nextStatus = e.target.value as AppointmentStatus;
                                    store.updateAppointmentStatus(apt.id, nextStatus);
                                    showToast(
                                      `${apt.bookingId} updated to ${nextStatus} & synced.`
                                    );
                                  }}
                                  className={`min-h-[38px] px-2.5 rounded-lg bg-[#080C10] border border-white/15 text-sm font-medium ${statusTextColor(
                                    apt.status
                                  )}`}
                                >
                                  {STATUS_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt} className="text-white">
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {apt.status === 'Pending Payment' && (
                                    <button
                                      type="button"
                                      onClick={() => onNavigate(`/pay/${apt.bookingId}`)}
                                      title="Open JazzCash payment link"
                                      className="inline-flex items-center justify-center gap-1 h-9 px-2.5 rounded-lg bg-[#D4AF37] text-[#110E05] text-xs font-semibold cursor-pointer"
                                    >
                                      <CreditCard className="w-3.5 h-3.5" />
                                      <span>Pay</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={syncingId === apt.id}
                                    onClick={() => void handleRetrySync(apt.id)}
                                    title="Send to Google Sheets"
                                    aria-label={`Sync ${apt.bookingId}`}
                                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-white/10 text-teal-300 hover:border-teal-400 cursor-pointer disabled:opacity-50"
                                  >
                                    <RefreshCw
                                      className={`w-4 h-4 ${syncingId === apt.id ? 'animate-spin' : ''}`}
                                    />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      store.deleteAppointment(apt.id);
                                      showToast(`Removed ${apt.bookingId}.`, 'amber');
                                    }}
                                    title="Delete booking"
                                    aria-label={`Delete ${apt.bookingId}`}
                                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-white/10 text-slate-400 hover:text-rose-300 hover:border-rose-400/50 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* Tab: Payments */}
        {tab === 'payments' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-300">
              <span>
                Advance collected:{' '}
                <strong className="font-mono-tabular text-teal-300">
                  {formatPkr(stats.paidAdvanceTotalPkr)}
                </strong>
              </span>
              <span>
                Pending advances:{' '}
                <strong className="font-mono-tabular text-amber-300">
                  {formatPkr(stats.pendingPaymentsTotalPkr)}
                </strong>
              </span>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-10 text-center text-slate-400">
                No payment records match your search.
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {filteredPayments.map((pay) => (
                    <article
                      key={pay.id}
                      className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono-tabular text-xs text-[#D4AF37]">
                            {pay.bookingId} · {pay.txnId}
                          </div>
                          <h3 className="text-base font-semibold text-white">
                            {pay.customerName}
                          </h3>
                          <p className="text-xs text-slate-400">{pay.serviceName}</p>
                        </div>
                        <span
                          className={`text-xs font-semibold ${
                            pay.status === 'Paid'
                              ? 'text-emerald-300'
                              : pay.status === 'Pending'
                                ? 'text-amber-300'
                                : 'text-rose-300'
                          }`}
                        >
                          {pay.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-white/[0.06]">
                        <div>
                          <span className="text-slate-400 block">Paid</span>
                          <span className="font-mono-tabular text-white font-semibold">
                            {formatPkr(pay.amountPaidPkr)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Pending</span>
                          <span className="font-mono-tabular text-amber-300 font-semibold">
                            {formatPkr(pay.pendingAmountPkr)}
                          </span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-400">Method: </span>
                          <span className="text-slate-200">{pay.method}</span>
                        </div>
                      </div>

                      {pay.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => onNavigate(`/pay/${pay.bookingId}`)}
                          className="min-h-[44px] w-full rounded-xl bg-[#D4AF37] text-[#110E05] text-sm font-semibold cursor-pointer"
                        >
                          Open Payment Link
                        </button>
                      )}
                    </article>
                  ))}
                </div>

                <div className="hidden md:block rounded-2xl border border-white/[0.08] bg-[#0E141B] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                          <th className="py-3.5 px-4">Booking</th>
                          <th className="py-3.5 px-4">Customer</th>
                          <th className="py-3.5 px-4 text-right">Amount Paid</th>
                          <th className="py-3.5 px-4 text-right">Pending Amount</th>
                          <th className="py-3.5 px-4">Method</th>
                          <th className="py-3.5 px-4">Txn ID</th>
                          <th className="py-3.5 px-4">Status</th>
                          <th className="py-3.5 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-sm">
                        {filteredPayments.map((pay) => (
                          <tr key={pay.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 px-4 font-mono-tabular text-[#D4AF37] whitespace-nowrap">
                              {pay.bookingId}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-medium text-white">
                                {pay.customerName}
                              </div>
                              <div className="font-mono-tabular text-xs text-slate-400">
                                {pay.phone}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular text-emerald-300 whitespace-nowrap">
                              {formatPkr(pay.amountPaidPkr)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular text-amber-300 whitespace-nowrap">
                              {formatPkr(pay.pendingAmountPkr)}
                            </td>
                            <td className="py-3 px-4 text-slate-200">{pay.method}</td>
                            <td className="py-3 px-4 font-mono-tabular text-slate-300 whitespace-nowrap">
                              {pay.txnId}
                            </td>
                            <td
                              className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${
                                pay.status === 'Paid'
                                  ? 'text-emerald-300'
                                  : pay.status === 'Pending'
                                    ? 'text-amber-300'
                                    : 'text-rose-300'
                              }`}
                            >
                              {pay.status}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {pay.status === 'Pending' ? (
                                <button
                                  type="button"
                                  onClick={() => onNavigate(`/pay/${pay.bookingId}`)}
                                  className="min-h-[36px] px-3 rounded-lg bg-[#D4AF37] text-[#110E05] text-xs font-semibold cursor-pointer"
                                >
                                  Pay Link
                                </button>
                              ) : (
                                <span className="text-xs text-slate-500">Completed</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {/* Tab: Customers */}
        {tab === 'customers' && (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCustomers.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-white/[0.08] bg-[#0E141B] p-10 text-center text-slate-400">
                No customers match your search.
              </div>
            ) : (
              filteredCustomers.map((customer) => {
                const count = store.appointments.filter(
                  (a) => a.customerId === customer.id
                ).length;
                return (
                  <article
                    key={customer.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-5 flex flex-col justify-between"
                  >
                    <div>
                      <h3 className="font-display text-lg font-semibold text-white">
                        {customer.name}
                      </h3>
                      <p className="font-mono-tabular text-sm text-teal-300 mt-0.5">
                        {customer.phone}
                      </p>
                      {customer.email && (
                        <p className="text-xs text-slate-400 mt-1">{customer.email}</p>
                      )}
                      {customer.notes && (
                        <p className="text-sm text-slate-300 mt-3">{customer.notes}</p>
                      )}
                    </div>
                    <div className="mt-4 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs text-slate-400">
                      <span className="tabular-nums">
                        {customer.totalVisits} visits · {count} bookings
                      </span>
                      <span>Last: {formatReadableDate(customer.lastVisit)}</span>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* Tab: Call Logs */}
        {tab === 'calls' && (
          <section className="space-y-3">
            {filteredCalls.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-10 text-center text-slate-400">
                No call logs match your search.
              </div>
            ) : (
              filteredCalls.map((log) => {
                const expanded = expandedCallId === log.id;
                const sync = syncLabel(log.sheetSyncStatus);
                return (
                  <article
                    key={log.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#0E141B] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedCallId(expanded ? null : log.id)}
                      className="w-full p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-white/[0.02] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 mb-1">
                          <span
                            className={
                              log.outcome === 'Booked'
                                ? 'text-teal-300 font-medium'
                                : log.outcome === 'Pending Payment'
                                  ? 'text-amber-300 font-medium'
                                  : log.outcome === 'Cancelled'
                                    ? 'text-rose-300 font-medium'
                                    : log.outcome === 'Inquiry'
                                      ? 'text-[#D4AF37] font-medium'
                                      : 'text-slate-300 font-medium'
                            }
                          >
                            {log.outcome}
                          </span>
                          {log.bookingId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular text-[#D4AF37]">
                                {log.bookingId}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            {formatDuration(log.durationSeconds)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={sync.color}>Sheets: {sync.text}</span>
                        </div>
                        <h3 className="text-base font-semibold text-white">
                          {log.callerName}{' '}
                          <span className="font-mono-tabular text-sm font-normal text-slate-400">
                            {log.callerPhone}
                          </span>
                        </h3>
                        <p className="text-sm text-slate-400">
                          {log.serviceRequested || 'General call'} ·{' '}
                          {new Date(log.createdAt).toLocaleString()}
                        </p>
                        {log.reminderNote && (
                          <p className="text-xs text-amber-200 mt-1.5">
                            Reminder: {log.reminderNote}
                          </p>
                        )}
                      </div>

                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-300 shrink-0">
                        <span>{expanded ? 'Hide Transcript' : 'View Transcript'}</span>
                        {expanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </div>
                    </button>

                    {expanded && (
                      <div className="border-t border-white/[0.08] bg-[#0A0F14] p-4 sm:p-5 space-y-2.5">
                        {log.transcript.length === 0 ? (
                          <p className="text-sm text-slate-400">No transcript recorded.</p>
                        ) : (
                          log.transcript.map((m) => (
                            <div key={m.id} className="text-sm leading-relaxed">
                              <span
                                className={`font-semibold mr-2 ${
                                  m.sender === 'ai'
                                    ? 'text-teal-300'
                                    : m.sender === 'customer'
                                      ? 'text-[#D4AF37]'
                                      : 'text-slate-400'
                                }`}
                              >
                                {m.sender === 'ai'
                                  ? 'Noor:'
                                  : m.sender === 'customer'
                                    ? 'Caller:'
                                    : 'Note:'}
                              </span>
                              <span className="text-slate-200">{m.text}</span>
                              <span className="font-mono-tabular text-xs text-slate-500 ml-2">
                                {m.timestamp}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* Tab: Services & Timings */}
        {tab === 'services' && (
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-white">
                  Services &amp; Available Timings
                </h2>
                <p className="text-sm text-slate-400">
                  Changes appear immediately on the Services page and Live Call Demo.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewService}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add Service</span>
              </button>
            </div>

            {serviceFormOpen && editingService && (
              <form
                onSubmit={handleSaveService}
                className="rounded-2xl border border-teal-500/40 bg-[#0D1A1C] p-5 sm:p-6 space-y-4 animate-fade-up"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-semibold text-white">
                    {store.services.some((s) => s.id === editingService.id)
                      ? 'Edit Service'
                      : 'New Service'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setServiceFormOpen(false);
                      setEditingService(null);
                    }}
                    className="w-10 h-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Close service editor"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <label className="block sm:col-span-2">
                    <span className="block text-sm text-slate-300 mb-1">Service Name *</span>
                    <input
                      type="text"
                      value={editingService.name}
                      onChange={(e) =>
                        setEditingService({ ...editingService, name: e.target.value })
                      }
                      placeholder="e.g. Hydra Facial"
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#080C10] border border-white/15 text-white text-base"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-sm text-slate-300 mb-1">Category</span>
                    <select
                      value={editingService.category}
                      onChange={(e) =>
                        setEditingService({
                          ...editingService,
                          category: e.target.value as 'Clinic' | 'Salon',
                        })
                      }
                      className="w-full min-h-[46px] px-3 rounded-xl bg-[#080C10] border border-white/15 text-white text-base"
                    >
                      <option value="Clinic">Clinic</option>
                      <option value="Salon">Salon</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="block text-sm text-slate-300 mb-1">Price ($)</span>
                    <input
                      type="number"
                      min={0}
                      value={editingService.price}
                      onChange={(e) =>
                        setEditingService({
                          ...editingService,
                          price: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#080C10] border border-white/15 text-white text-base"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block sm:col-span-2">
                    <span className="block text-sm text-slate-300 mb-1">Description</span>
                    <input
                      type="text"
                      value={editingService.description}
                      onChange={(e) =>
                        setEditingService({
                          ...editingService,
                          description: e.target.value,
                        })
                      }
                      placeholder="Short plain-English description"
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#080C10] border border-white/15 text-white text-base"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-sm text-slate-300 mb-1">Duration (mins)</span>
                    <input
                      type="number"
                      min={5}
                      step={5}
                      value={editingService.durationMins}
                      onChange={(e) =>
                        setEditingService({
                          ...editingService,
                          durationMins: Math.max(5, Number(e.target.value) || 30),
                        })
                      }
                      className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#080C10] border border-white/15 text-white text-base"
                    />
                  </label>
                </div>

                <div>
                  <span className="block text-sm text-slate-300 mb-2">
                    Available Time Slots
                  </span>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {editingService.availableSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleRemoveSlot(slot)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg border border-white/15 bg-[#080C10] text-sm font-mono-tabular text-slate-200 hover:border-rose-400 hover:text-rose-200 cursor-pointer"
                        title="Tap to remove time slot"
                      >
                        <span>{slot}</span>
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 max-w-sm">
                    <input
                      type="text"
                      value={newSlotInput}
                      onChange={(e) => setNewSlotInput(e.target.value)}
                      placeholder="e.g. 08:00 PM"
                      className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[#080C10] border border-white/15 text-white text-base"
                    />
                    <button
                      type="button"
                      onClick={handleAddSlot}
                      className="min-h-[44px] px-4 rounded-xl border border-teal-400/50 text-teal-200 text-sm font-semibold hover:bg-teal-500/10 cursor-pointer shrink-0"
                    >
                      Add Slot
                    </button>
                  </div>
                </div>

                <label className="inline-flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingService.active}
                    onChange={(e) =>
                      setEditingService({ ...editingService, active: e.target.checked })
                    }
                    className="w-5 h-5 accent-teal-500"
                  />
                  <span>Active (available for callers to book)</span>
                </label>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="submit"
                    className="min-h-[48px] px-6 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-sm cursor-pointer"
                  >
                    Save Service
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setServiceFormOpen(false);
                      setEditingService(null);
                    }}
                    className="min-h-[48px] px-6 rounded-xl border border-white/15 text-slate-200 text-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {store.services.map((srv) => (
                <article
                  key={srv.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-slate-400">
                          {srv.category} · {srv.durationMins} mins ·{' '}
                          <span className={srv.active ? 'text-teal-300' : 'text-amber-300'}>
                            {srv.active ? 'Active' : 'Paused'}
                          </span>
                        </p>
                        <h3 className="font-display text-lg font-semibold text-white mt-0.5">
                          {srv.name}
                        </h3>
                      </div>
                      <span className="font-mono-tabular text-base font-semibold text-[#D4AF37]">
                        {formatCurrency(srv.price)}
                      </span>
                    </div>
                    <p className="text-sm text-slate-300 mt-2">{srv.description}</p>
                    <p className="font-mono-tabular text-xs text-slate-400 mt-3 leading-relaxed">
                      Slots: {srv.availableSlots.join(' · ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => openEditService(srv)}
                      className="min-h-[44px] flex-1 rounded-xl border border-white/15 text-sm font-medium text-white hover:border-teal-400 cursor-pointer"
                    >
                      Edit Price &amp; Timings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        store.deleteService(srv.id);
                        showToast(`Removed ${srv.name}.`, 'amber');
                      }}
                      className="min-h-[44px] w-11 inline-flex items-center justify-center rounded-xl border border-white/15 text-slate-400 hover:text-rose-300 hover:border-rose-400/50 cursor-pointer"
                      aria-label={`Delete ${srv.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Tab: Settings & Contact Inquiries */}
        {tab === 'settings' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              <form
                onSubmit={handleSaveSettings}
                className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 space-y-4"
              >
                <h2 className="font-display text-xl font-semibold text-white">
                  Google Sheets Connection
                </h2>
                <p className="text-sm text-slate-400">
                  Connected via{' '}
                  <code className="font-mono-tabular text-teal-300">SHEETS_WEBAPP_URL</code>{' '}
                  in <code className="font-mono-tabular text-slate-300">src/config.ts</code>.
                  You can override either URL here anytime.
                </p>

                <label className="block">
                  <span className="block text-sm font-medium text-slate-200 mb-1.5">
                    Apps Script Web App URL
                  </span>
                  <input
                    type="url"
                    value={webAppUrlInput}
                    onChange={(e) => setWebAppUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="block text-sm font-medium text-slate-200 mb-1.5">
                    Google Sheet Link (for “Open Google Sheet” button)
                  </span>
                  <input
                    type="url"
                    value={sheetUrlInput}
                    onChange={(e) => setSheetUrlInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
                  />
                </label>

                <button
                  type="submit"
                  className="min-h-[48px] px-6 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-sm cursor-pointer"
                >
                  Save Connection Settings
                </button>
              </form>

              <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="font-display text-lg font-semibold text-white">
                    Apps Script Reference Snippet
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleCopyScript()}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-lg border border-white/15 text-xs font-medium text-slate-200 hover:border-teal-400 cursor-pointer"
                  >
                    {copiedScript ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-teal-300" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Script</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="rounded-xl bg-[#080C10] border border-white/[0.06] p-4 text-xs font-mono-tabular text-slate-300 overflow-x-auto leading-relaxed">
                  {APPS_SCRIPT_TEMPLATE}
                </pre>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6">
                <h2 className="font-display text-lg font-semibold text-white mb-3">
                  Contact Form Inquiries ({store.inquiries.length})
                </h2>
                {store.inquiries.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    Messages sent from the Contact page will appear here.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {store.inquiries.map((inq) => (
                      <div
                        key={inq.id}
                        className="rounded-xl bg-[#080C10] border border-white/[0.06] p-4 text-sm"
                      >
                        <div className="font-semibold text-white">{inq.name}</div>
                        <div className="font-mono-tabular text-xs text-teal-300 mt-0.5">
                          {inq.phone}
                          {inq.businessName ? ` · ${inq.businessName}` : ''}
                        </div>
                        <p className="text-slate-300 mt-2">{inq.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6">
                <h2 className="font-display text-lg font-semibold text-white mb-2">
                  Voice Status
                </h2>
                {(() => {
                  const vs = getVoiceRuntimeStatus();
                  return (
                    <div className="space-y-2 text-sm text-slate-300">
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        <span>
                          Provider: <strong className="text-teal-300">{vs.provider}</strong>
                        </span>
                        <span>
                          Voice: <strong className="text-[#D4AF37]">{vs.voiceName}</strong>
                        </span>
                        <span>
                          Model: <code className="font-mono-tabular text-slate-200">{vs.model}</code>
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {vs.fallbackActive
                          ? 'Fallback active: switched to browser speechSynthesis after an API/quota error this session.'
                          : 'Automatic fallback: switches to browser speechSynthesis if any API error, 401/429, or credit limit occurs.'}
                      </p>
                      <p className="text-xs text-amber-200/90">
                        Demo key in client config — move server-side for a real client.
                      </p>
                    </div>
                  );
                })()}
              </div>

              <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6">
                <h2 className="font-display text-lg font-semibold text-white mb-2">
                  Reset Demo Data
                </h2>
                <p className="text-sm text-slate-400 mb-4">
                  Restores the original 8 sample appointments, 6 customers, sample
                  payments, and default services in local storage.
                </p>
                {confirmReset ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        store.resetDemoData();
                        setConfirmReset(false);
                        showToast('Demo data restored to defaults.', 'teal');
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold cursor-pointer"
                    >
                      Yes, Reset Everything
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="min-h-[44px] px-4 rounded-xl border border-white/15 text-slate-200 text-sm cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-white/15 text-slate-200 hover:border-rose-400 hover:text-rose-200 text-sm font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>Restore Seed Data</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
