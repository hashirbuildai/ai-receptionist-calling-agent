import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { BUSINESS_INFO } from '../config';
import { formatReadableDate } from '../data/seed';
import {
  ADVANCE_AMOUNT_PKR,
  BANK_ACCOUNTS,
  TEST_MPIN,
  buildJazzCashPayload,
  formatPkr,
  getServiceTotalPkr,
  handleJazzCashReturn,
} from '../lib/jazzcash';
import type { CrmStore } from '../store/crmStore';
import type { PaymentMethod, PaymentRecord } from '../types';

interface PaymentPageProps {
  bookingId: string;
  store: CrmStore;
  onNavigate: (path: string) => void;
}

const METHODS: Array<{
  id: PaymentMethod;
  title: string;
  subtitle: string;
  icon: typeof Smartphone;
}> = [
  {
    id: 'JazzCash Mobile Account',
    title: 'JazzCash Mobile Account',
    subtitle: 'Instant approval with mobile number & MPIN',
    icon: Smartphone,
  },
  {
    id: 'Debit/Credit Card',
    title: 'Debit / Credit Card',
    subtitle: 'Visa, Mastercard, or PayPak',
    icon: CreditCard,
  },
  {
    id: 'Bank Transfer',
    title: 'Bank Transfer',
    subtitle: 'Meezan, HBL, UBL, or MCB IBAN',
    icon: Building2,
  },
  {
    id: 'Easypaisa',
    title: 'Easypaisa Mobile Wallet',
    subtitle: 'Approve with Easypaisa number & PIN',
    icon: Smartphone,
  },
];

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function PaymentPage({ bookingId, store, onNavigate }: PaymentPageProps) {
  const appointment = store.findAppointmentByBookingId(bookingId);
  const existingPaidPayment = useMemo(
    () =>
      store.payments.find(
        (p) =>
          p.bookingId.toUpperCase() === bookingId.toUpperCase() &&
          p.status === 'Paid'
      ),
    [bookingId, store.payments]
  );

  const [method, setMethod] = useState<PaymentMethod>('JazzCash Mobile Account');
  const [mobile, setMobile] = useState(appointment?.phone.replace(/\s+/g, '') || '');
  const [mpin, setMpin] = useState('');

  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolder, setCardHolder] = useState(appointment?.customerName || '');

  const [selectedBankCode, setSelectedBankCode] = useState<'MEEZAN' | 'HBL' | 'UBL' | 'MCB'>(
    'MEEZAN'
  );
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);
  const [receipt, setReceipt] = useState<PaymentRecord | null>(existingPaidPayment || null);
  const [syncMessage, setSyncMessage] = useState('');

  const serviceTotalPkr = appointment ? getServiceTotalPkr(appointment.price) : 0;
  const remainingPkr = Math.max(0, serviceTotalPkr - ADVANCE_AMOUNT_PKR);
  const selectedBank =
    BANK_ACCOUNTS.find((b) => b.code === selectedBankCode) || BANK_ACCOUNTS[0];

  const jcPayload = useMemo(() => {
    if (!appointment) return null;
    return buildJazzCashPayload({
      bookingId: appointment.bookingId,
      amountPkr: ADVANCE_AMOUNT_PKR,
      customerPhone: appointment.phone,
      serviceName: appointment.serviceName,
      txnType:
        method === 'Debit/Credit Card'
          ? 'MIGS'
          : method === 'Bank Transfer'
            ? 'OTC'
            : 'MWALLET',
    });
  }, [appointment, method]);

  const handleCopy = async (value: string, fieldKey: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore
    }
  };

  const executeGatewaySubmit = async (accountMasked: string, shouldFail = false, failMsg = '') => {
    if (!appointment) return;
    setProcessing(true);
    setError('');

    await new Promise((resolve) => window.setTimeout(resolve, 900));

    const gatewayResponse = handleJazzCashReturn({
      pp_ResponseCode: shouldFail ? '121' : '000',
      pp_ResponseMessage: shouldFail
        ? failMsg
        : 'Transaction approved successfully.',
      pp_TxnRefNo: jcPayload?.pp_TxnRefNo,
    });

    if (!gatewayResponse.success) {
      setProcessing(false);
      setError(`${gatewayResponse.responseMessage} Please try again.`);
      return;
    }

    const completed = await store.completePayment({
      bookingId: appointment.bookingId,
      method,
      accountMasked,
      amountPkr: ADVANCE_AMOUNT_PKR,
      txnId: gatewayResponse.txnId,
    });

    setProcessing(false);
    if (completed) {
      setReceipt(completed.payment);
      setSyncMessage(completed.syncResult.message);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!appointment || processing) return;

    if (method === 'JazzCash Mobile Account' || method === 'Easypaisa') {
      const digits = mobile.replace(/\D/g, '');
      if (digits.length < 10) {
        setError('Please enter a valid 11-digit mobile wallet number (e.g. 03001234567).');
        return;
      }
      if (!/^\d{4}$/.test(mpin.trim())) {
        setError('Please enter your 4-digit PIN (test PIN: 1234).');
        return;
      }
      const masked = `${digits.slice(0, 4)}••••${digits.slice(-3)}`;
      if (mpin.trim() !== TEST_MPIN) {
        await executeGatewaySubmit(
          masked,
          true,
          `Incorrect ${method === 'Easypaisa' ? 'Easypaisa' : 'JazzCash'} MPIN. (Test mode: use PIN 1234)`
        );
        return;
      }
      await executeGatewaySubmit(masked);
      return;
    }

    if (method === 'Debit/Credit Card') {
      const cardDigits = cardNumber.replace(/\D/g, '');
      if (cardDigits.length < 15) {
        setError('Please enter a valid 16-digit card number.');
        return;
      }
      const expMatch = cardExpiry.match(/^(\d{2})\/(\d{2})$/);
      if (!expMatch || Number(expMatch[1]) < 1 || Number(expMatch[1]) > 12) {
        setError('Please enter a valid expiry date (MM/YY).');
        return;
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        setError('Please enter a valid 3 or 4 digit CVV.');
        return;
      }
      if (cardHolder.trim().length < 2) {
        setError('Please enter the name shown on your card.');
        return;
      }
      await executeGatewaySubmit(`•••• ${cardDigits.slice(-4)}`);
      return;
    }

    if (method === 'Bank Transfer') {
      await executeGatewaySubmit(`${selectedBank.name} ••${selectedBank.accountNumber.slice(-4)}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-neutral-900 overflow-x-hidden flex flex-col">
      {/* Separate JazzCash-branded hosted gateway header (NO NoorDesk nav) */}
      <header className="bg-[#111111] text-white border-b-4 border-[#C8102E]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#C8102E] flex items-center justify-center font-display font-bold text-white text-sm shrink-0">
              JC
            </div>
            <div className="leading-tight min-w-0">
              <div className="font-display text-lg font-bold tracking-tight">
                Jazz<span className="text-[#F5B700]">Cash</span>
              </div>
              <div className="text-[11px] text-neutral-300 truncate">
                Secure Hosted Checkout
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Lock className="w-4 h-4 text-[#F5B700]" aria-hidden="true" />
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white/10 text-neutral-200 whitespace-nowrap">
              Demo / Test mode
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {!appointment ? (
          <div className="max-w-md mx-auto bg-white rounded-2xl border border-neutral-200 p-8 text-center shadow-sm">
            <AlertCircle className="w-10 h-10 text-[#C8102E] mx-auto mb-3" />
            <h1 className="font-display text-xl font-bold text-neutral-900 mb-2">
              Booking not found
            </h1>
            <p className="text-sm text-neutral-600 mb-6">
              We could not find booking reference{' '}
              <span className="font-mono font-semibold">{bookingId}</span>. Please start a
              booking or check your CRM dashboard.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={() => onNavigate('/demo')}
                className="min-h-[48px] px-5 rounded-xl bg-[#C8102E] text-white font-semibold text-sm cursor-pointer"
              >
                Go to Live Call Demo
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="min-h-[48px] px-5 rounded-xl border border-neutral-300 text-neutral-800 font-semibold text-sm cursor-pointer"
              >
                Back to Home
              </button>
            </div>
          </div>
        ) : receipt ? (
          /* Success Receipt Screen */
          <div className="max-w-lg mx-auto bg-white rounded-2xl border border-neutral-200 overflow-hidden shadow-sm animate-fade-up">
            <div className="bg-[#111111] text-white px-6 py-7 text-center border-b-4 border-emerald-500">
              <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <p className="text-xs font-medium text-emerald-300 mb-1">
                Payment Successful
              </p>
              <h1 className="font-display text-3xl font-bold tabular-nums">
                {formatPkr(receipt.amountPaidPkr)}
              </h1>
              <p className="text-sm text-neutral-300 mt-1">
                Booking status updated to <strong>Confirmed</strong>
              </p>
            </div>

            <div className="p-6 space-y-5">
              <dl className="divide-y divide-neutral-200 text-sm">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-neutral-500">Booking ID</dt>
                  <dd className="font-mono font-bold text-neutral-900">
                    {receipt.bookingId}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-neutral-500">Transaction ID</dt>
                  <dd className="font-mono font-bold text-[#C8102E]">{receipt.txnId}</dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-neutral-500">Payment Method</dt>
                  <dd className="font-medium text-neutral-900 text-right">
                    {receipt.method}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-neutral-500">Amount Paid</dt>
                  <dd className="font-mono font-semibold text-emerald-700">
                    {formatPkr(receipt.amountPaidPkr)}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-neutral-500">Remaining at Clinic</dt>
                  <dd className="font-mono text-neutral-800">
                    {formatPkr(receipt.pendingAmountPkr)}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-neutral-500">Status</dt>
                  <dd className="font-semibold text-emerald-700">Confirmed</dd>
                </div>
              </dl>

              {syncMessage && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800">
                  {syncMessage}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/')}
                  className="min-h-[48px] rounded-xl bg-[#111111] hover:bg-neutral-800 text-white font-semibold text-sm cursor-pointer"
                >
                  Back to Home
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/admin')}
                  className="min-h-[48px] rounded-xl bg-[#C8102E] hover:bg-[#a90d27] text-white font-semibold text-sm cursor-pointer"
                >
                  View in CRM
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Active Checkout Grid */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Order Summary */}
            <aside className="lg:col-span-5 bg-white rounded-2xl border border-neutral-200 overflow-hidden shadow-sm">
              <div className="bg-[#111111] text-white px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-neutral-400">Merchant</p>
                  <h2 className="font-display text-base font-semibold">
                    {BUSINESS_INFO.clinicExampleName}
                  </h2>
                </div>
                <ShieldCheck className="w-6 h-6 text-[#F5B700]" />
              </div>

              <div className="p-5 space-y-4 text-sm">
                <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                  <span className="text-neutral-500">Booking ID</span>
                  <span className="font-mono font-bold text-neutral-900">
                    {appointment.bookingId}
                  </span>
                </div>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="text-neutral-500">Customer</span>
                    <span className="font-medium text-neutral-900 text-right">
                      {appointment.customerName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-neutral-500">Phone</span>
                    <span className="font-mono text-neutral-800">{appointment.phone}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-neutral-500">Service</span>
                    <span className="font-medium text-neutral-900 text-right">
                      {appointment.serviceName}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-neutral-500">Appointment</span>
                    <span className="text-neutral-800 text-right">
                      {formatReadableDate(appointment.date)} · {appointment.time}
                    </span>
                  </div>
                </div>

                <div className="border-t border-neutral-200 pt-4 space-y-2">
                  <div className="flex justify-between text-neutral-600">
                    <span>Service Total</span>
                    <span className="font-mono">{formatPkr(serviceTotalPkr)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>Remaining (Pay at Visit)</span>
                    <span className="font-mono">{formatPkr(remainingPkr)}</span>
                  </div>
                  <div className="flex justify-between items-baseline pt-2 border-t border-neutral-200">
                    <span className="font-semibold text-neutral-900">
                      Advance Payable Now
                    </span>
                    <span className="font-display text-2xl font-bold text-[#C8102E] tabular-nums">
                      {formatPkr(ADVANCE_AMOUNT_PKR)}
                    </span>
                  </div>
                </div>

                {jcPayload && (
                  <div className="rounded-xl bg-neutral-50 border border-neutral-200 p-3 text-[11px] font-mono text-neutral-500 break-all">
                    <div>Ref: {jcPayload.pp_TxnRefNo}</div>
                    <div>Amount: {jcPayload.pp_Amount} paisa · {jcPayload.pp_TxnType}</div>
                  </div>
                )}
              </div>
            </aside>

            {/* Payment Form */}
            <section className="lg:col-span-7 bg-white rounded-2xl border border-neutral-200 p-5 sm:p-7 shadow-sm">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-neutral-900 mb-1">
                Choose payment method
              </h1>
              <p className="text-sm text-neutral-600 mb-5">
                Pay {formatPkr(ADVANCE_AMOUNT_PKR)} advance to confirm your booking.
                (Test mode: PIN <strong className="font-mono">1234</strong> succeeds)
              </p>

              {/* Method Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-6">
                {METHODS.map((item) => {
                  const Icon = item.icon;
                  const active = method === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMethod(item.id);
                        setError('');
                      }}
                      className={`min-h-[60px] p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#C8102E] bg-[#FFF5F6]'
                          : 'border-neutral-200 hover:border-neutral-400 bg-white'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
                          active ? 'text-[#C8102E]' : 'text-neutral-500'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-neutral-900">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {item.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {(method === 'JazzCash Mobile Account' || method === 'Easypaisa') && (
                  <div className="space-y-4">
                    <label className="block">
                      <span className="block text-sm font-medium text-neutral-800 mb-1.5">
                        {method === 'Easypaisa' ? 'Easypaisa' : 'JazzCash'} Mobile Number
                      </span>
                      <input
                        type="tel"
                        value={mobile}
                        onChange={(e) => setMobile(e.target.value)}
                        placeholder="03001234567"
                        className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base focus:border-[#C8102E] focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-sm font-medium text-neutral-800 mb-1.5">
                        4-Digit MPIN{' '}
                        <span className="text-xs font-normal text-neutral-500">
                          (test PIN: 1234)
                        </span>
                      </span>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={mpin}
                        onChange={(e) => setMpin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="••••"
                        className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base tracking-[0.4em] font-mono focus:border-[#C8102E] focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {method === 'Debit/Credit Card' && (
                  <div className="space-y-4">
                    <label className="block">
                      <span className="block text-sm font-medium text-neutral-800 mb-1.5">
                        Cardholder Name
                      </span>
                      <input
                        type="text"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="Name on card"
                        className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base focus:border-[#C8102E] focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-sm font-medium text-neutral-800 mb-1.5">
                        Card Number
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                        placeholder="4242 4242 4242 4242"
                        className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base font-mono focus:border-[#C8102E] focus:outline-none"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="block text-sm font-medium text-neutral-800 mb-1.5">
                          Expiry (MM/YY)
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                          placeholder="08/28"
                          className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base font-mono focus:border-[#C8102E] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="block text-sm font-medium text-neutral-800 mb-1.5">
                          CVV
                        </span>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={cardCvv}
                          onChange={(e) =>
                            setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="123"
                          className="w-full min-h-[48px] px-4 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base font-mono focus:border-[#C8102E] focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {method === 'Bank Transfer' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {BANK_ACCOUNTS.map((bank) => (
                        <button
                          key={bank.code}
                          type="button"
                          onClick={() => setSelectedBankCode(bank.code)}
                          className={`min-h-[44px] px-3 rounded-xl border text-sm font-semibold cursor-pointer ${
                            selectedBankCode === bank.code
                              ? 'border-[#C8102E] bg-[#FFF5F6] text-[#C8102E]'
                              : 'border-neutral-200 text-neutral-700 hover:border-neutral-400'
                          }`}
                        >
                          {bank.code}
                        </button>
                      ))}
                    </div>

                    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3 text-sm">
                      <div>
                        <div className="text-xs text-neutral-500">Bank</div>
                        <div className="font-semibold text-neutral-900">
                          {selectedBank.name} · {selectedBank.branch}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-neutral-500">Account Title</div>
                        <div className="font-medium text-neutral-900">
                          {selectedBank.accountTitle}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs text-neutral-500">Account Number</div>
                          <div className="font-mono font-semibold text-neutral-900 break-all">
                            {selectedBank.accountNumber}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(selectedBank.accountNumber, 'account')
                          }
                          className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg border border-neutral-300 bg-white text-xs font-medium text-neutral-800 shrink-0 cursor-pointer"
                        >
                          {copiedField === 'account' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs text-neutral-500">IBAN</div>
                          <div className="font-mono text-xs sm:text-sm font-semibold text-neutral-900 break-all">
                            {selectedBank.iban}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopy(selectedBank.iban, 'iban')}
                          className="inline-flex items-center gap-1 min-h-[40px] px-3 rounded-lg border border-neutral-300 bg-white text-xs font-medium text-neutral-800 shrink-0 cursor-pointer"
                        >
                          {copiedField === 'iban' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={processing}
                  className="min-h-[52px] w-full rounded-xl bg-[#C8102E] hover:bg-[#a90d27] text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {processing ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Verifying Payment...</span>
                    </>
                  ) : method === 'Bank Transfer' ? (
                    <span>I have paid {formatPkr(ADVANCE_AMOUNT_PKR)} — Confirm Booking</span>
                  ) : (
                    <span>Pay {formatPkr(ADVANCE_AMOUNT_PKR)} Securely</span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={processing}
                  onClick={() => onNavigate('/demo')}
                  className="min-h-[44px] w-full rounded-xl text-sm font-medium text-neutral-600 hover:text-neutral-900 cursor-pointer"
                >
                  Cancel &amp; Pay Later
                </button>
              </form>
            </section>
          </div>
        )}
      </main>

      <footer className="py-5 px-4 text-center text-xs text-neutral-500 border-t border-neutral-200 bg-white">
        Secured JazzCash Checkout Simulation · Demo / Test Mode — No real money is charged.
      </footer>
    </div>
  );
}
