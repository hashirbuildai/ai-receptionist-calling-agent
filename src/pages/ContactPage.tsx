import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, Mail, MapPin, Phone } from 'lucide-react';
import { BUSINESS_INFO } from '../config';
import type { ContactInquiry, RoutePath } from '../types';

interface ContactPageProps {
  onSubmitInquiry: (input: Omit<ContactInquiry, 'id' | 'createdAt'>) => void;
  onNavigate: (path: RoutePath) => void;
}

export function ContactPage({ onSubmitInquiry, onNavigate }: ContactPageProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please enter your name.');
      return;
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 7) {
      setError('Please enter a valid phone or WhatsApp number.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!message.trim()) {
      setError('Please tell us briefly how we can help.');
      return;
    }

    onSubmitInquiry({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim(),
      businessName: businessName.trim(),
      message: message.trim(),
    });

    setSubmitted(true);
    setName('');
    setPhone('');
    setEmail('');
    setBusinessName('');
    setMessage('');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="max-w-2xl mb-10">
        <p className="text-sm font-medium text-[#D4AF37] mb-2">Contact</p>
        <h1 className="font-display text-balance text-3xl sm:text-5xl font-semibold text-white mb-3">
          Get your AI chat desk set up in plain English
        </h1>
        <p className="text-base text-slate-300">
          Have questions about connecting your AI chat desk, clinic timings, or Google
          Sheet? Send us a note and our team will reach out.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-3.5">
              <Phone className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-white">Phone &amp; WhatsApp</h2>
                <p className="font-mono-tabular text-sm text-slate-300 mt-1">
                  {BUSINESS_INFO.phoneDisplay}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Mail className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-white">Email</h2>
                <p className="text-sm text-slate-300 mt-1">{BUSINESS_INFO.email}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <MapPin className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-white">Office</h2>
                <p className="text-sm text-slate-300 mt-1">{BUSINESS_INFO.address}</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <Clock className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-white">Hours</h2>
                <p className="text-sm text-slate-300 mt-1">{BUSINESS_INFO.hours}</p>
                <p className="text-xs text-teal-300 mt-1">{BUSINESS_INFO.aiHours}</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6">
            <h2 className="font-display text-lg font-semibold text-white mb-2">
              Want to test it first?
            </h2>
            <p className="text-sm text-slate-400 mb-4">
              Try booking an appointment with Noor in our live AI chat desk right now.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/demo')}
              className="min-h-[48px] w-full rounded-xl border border-teal-500/40 text-teal-300 hover:bg-teal-500/10 font-semibold text-sm transition-colors cursor-pointer"
            >
              Chat with Noor
            </button>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 sm:p-8">
            {submitted ? (
              <div className="py-10 text-center animate-fade-up">
                <CheckCircle2
                  className="w-12 h-12 text-teal-400 mx-auto mb-4"
                  aria-hidden="true"
                />
                <h2 className="font-display text-2xl font-semibold text-white mb-2">
                  Message saved
                </h2>
                <p className="text-base text-slate-300 max-w-md mx-auto mb-6">
                  Thanks for reaching out. Your inquiry has been stored in the demo CRM
                  system. We usually reply within one business day.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmitted(false)}
                  className="min-h-[48px] px-6 rounded-xl bg-[#14B8A6] text-[#041311] font-semibold text-sm transition-colors cursor-pointer"
                >
                  Send Another Message
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                <h2 className="font-display text-2xl font-semibold text-white mb-1">
                  Send us a message
                </h2>
                <p className="text-sm text-slate-400 mb-4">
                  Fields marked with * are required.
                </p>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
                  >
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-sm font-medium text-slate-200 mb-1.5">
                      Your Name *
                    </span>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Ayesha Khan"
                      className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-sm font-medium text-slate-200 mb-1.5">
                      Phone / WhatsApp *
                    </span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. 0300 1234567"
                      className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-sm font-medium text-slate-200 mb-1.5">
                      Email (optional)
                    </span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@clinic.com"
                      className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="block text-sm font-medium text-slate-200 mb-1.5">
                      Clinic or Salon Name
                    </span>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Noor Skin Studio"
                      className="w-full min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="block text-sm font-medium text-slate-200 mb-1.5">
                    Message *
                  </span>
                  <textarea
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Tell us what services you offer and how many bookings you get daily..."
                    className="w-full p-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none resize-y"
                  />
                </label>

                <button
                  type="submit"
                  className="min-h-[52px] w-full sm:w-auto px-8 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base transition-colors cursor-pointer"
                >
                  Send Message
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
