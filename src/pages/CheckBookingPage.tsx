import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Search,
  XCircle,
} from 'lucide-react';
import { formatReadableDate } from '../data/seed';
import { ADVANCE_AMOUNT_PKR, formatPkr } from '../lib/jazzcash';
import type { CrmStore } from '../store/crmStore';
import type { Appointment } from '../types';

interface CheckBookingPageProps {
  store: CrmStore;
  onNavigate: (path: string) => void;
}

export function CheckBookingPage({ store, onNavigate }: CheckBookingPageProps) {
  const [bookingId, setBookingId] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const [found, setFound] = useState<Appointment | null>(null);
  const [lookupSource, setLookupSource] = useState<'local' | 'sheets' | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setFound(null);
    setLookupSource(null);

    if (!bookingId.trim()) {
      setError('Please enter your Booking ID (for example: ND-9776).');
      return;
    }
    if (phone.replace(/\D/g, '').length < 7) {
      setError('Please enter the phone number used during booking.');
      return;
    }

    setLoading(true);
    const result = await store.lookupBooking(bookingId.trim(), phone.trim());
    setLoading(false);
    setSearched(true);

    if (result.appointment) {
      setFound(result.appointment);
      setLookupSource(result.source);
    } else if (result.error) {
      setError(result.error);
    }
  };

  const handlePayNow = (apt: Appointment) => {
    // Ensure remote Sheets booking is saved locally so /pay/:bookingId opens smoothly
    store.upsertExternalAppointment(apt);
    onNavigate(`/pay/${apt.bookingId}`);
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <div className="text-center mb-8">
        <p className="text-sm font-medium text-[#D4AF37] mb-2">Booking Lookup</p>
        <h1 className="font-display text-balance text-[clamp(1.9rem,4vw,3rem)] font-semibold text-white mb-3">
          Check Your Booking
        </h1>
        <p className="text-base text-slate-300">
          Enter your Booking ID and phone number to check your live appointment status or
          complete payment.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 sm:p-8 space-y-4"
        noValidate
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="block text-sm font-medium text-slate-200 mb-1.5">
              Booking ID
            </span>
            <input
              type="text"
              value={bookingId}
              onChange={(e) => setBookingId(e.target.value)}
              placeholder="e.g. ND-9776"
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base font-mono-tabular uppercase focus:border-teal-400 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-slate-200 mb-1.5">
              Phone Number
            </span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 03001234567"
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base font-mono-tabular focus:border-teal-400 focus:outline-none"
            />
          </label>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="min-h-[52px] w-full rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Checking booking...</span>
            </>
          ) : (
            <>
              <Search className="w-5 h-5" aria-hidden="true" />
              <span>Check Booking Status</span>
            </>
          )}
        </button>
      </form>

      {/* Found Booking Result */}
      {found && (
        <div className="mt-6 rounded-2xl border border-white/[0.12] bg-[#0E141B] p-6 sm:p-8 animate-fade-up">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div>
              <p className="text-xs text-slate-400 mb-1">
                Booking Reference ·{' '}
                {lookupSource === 'sheets' ? 'Verified via Google Sheets' : 'Saved record'}
              </p>
              <h2 className="font-mono-tabular text-2xl font-bold text-[#D4AF37]">
                {found.bookingId}
              </h2>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                found.status === 'Confirmed' || found.status === 'Completed'
                  ? 'text-emerald-300'
                  : found.status === 'Pending Payment'
                    ? 'text-amber-300'
                    : 'text-rose-300'
              }`}
            >
              {found.status === 'Confirmed' || found.status === 'Completed' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : found.status === 'Pending Payment' ? (
                <Clock className="w-5 h-5" />
              ) : (
                <XCircle className="w-5 h-5" />
              )}
              <span>{found.status}</span>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 text-sm">
            <div>
              <dt className="text-slate-400 text-xs">Customer</dt>
              <dd className="text-white font-medium text-base mt-0.5">
                {found.customerName}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400 text-xs">Phone</dt>
              <dd className="font-mono-tabular text-white text-base mt-0.5">
                {found.phone}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400 text-xs">Service</dt>
              <dd className="text-white font-medium text-base mt-0.5">
                {found.serviceName}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400 text-xs">Date &amp; Time</dt>
              <dd className="text-white font-medium text-base mt-0.5">
                {formatReadableDate(found.date)} · {found.time}
              </dd>
            </div>
          </dl>

          {found.status === 'Pending Payment' && (
            <button
              type="button"
              onClick={() => handlePayNow(found)}
              className="mt-2 min-h-[52px] w-full rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CreditCard className="w-5 h-5" />
              <span>Pay Now ({formatPkr(ADVANCE_AMOUNT_PKR)} Advance)</span>
            </button>
          )}
        </div>
      )}

      {/* Friendly Not Found */}
      {searched && !found && !loading && !error && (
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-[#0E141B] p-8 text-center animate-fade-up">
          <AlertCircle className="w-9 h-9 text-amber-300 mx-auto mb-3" />
          <h2 className="font-display text-xl font-semibold text-white mb-2">
            We couldn’t find that booking
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto mb-5">
            Please double-check your Booking ID (like <strong className="text-slate-200">ND-9776</strong>)
            and make sure the phone number matches the one used during booking.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/demo')}
            className="min-h-[48px] px-6 rounded-xl bg-[#14B8A6] text-[#041311] font-semibold text-sm cursor-pointer"
          >
            Book a New Appointment
          </button>
        </div>
      )}
    </div>
  );
}
