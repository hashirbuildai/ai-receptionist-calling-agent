import { useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  ChevronDown,
  Clock,
  FileSpreadsheet,
  Languages,
  PhoneCall,
} from 'lucide-react';
import { MEDIA_ASSETS } from '../config';
import { SafeImage } from '../components/SafeImage';
import type { RoutePath } from '../types';

interface HomePageProps {
  onNavigate: (path: RoutePath) => void;
}

const FEATURES = [
  {
    number: '01',
    icon: PhoneCall,
    title: 'Picks up every call in seconds',
    description:
      'When your front desk is busy with walk-in clients or closed for the night, your AI receptionist answers immediately so no booking slips away.',
    wide: true,
  },
  {
    number: '02',
    icon: Languages,
    title: 'English and Roman Urdu ready',
    description:
      'Greets callers naturally and understands everyday mixed phrasing like “Aaj facial ka slot mil jayega?” without forcing stiff menu numbers.',
    wide: false,
  },
  {
    number: '03',
    icon: CalendarCheck,
    title: 'Checks real open time slots',
    description:
      'Only offers times that are actually free in your schedule, asks for the client’s name and phone number, and gives a clear Booking ID.',
    wide: false,
  },
  {
    number: '04',
    icon: FileSpreadsheet,
    title: 'Updates your CRM and Google Sheet',
    description:
      'Every confirmed booking lands straight in your dashboard and posts directly to your Google Sheet so your team always works from one list.',
    wide: true,
  },
];

const STEPS = [
  {
    num: '01',
    title: 'Client calls your clinic or salon',
    text: 'The AI receptionist answers warmly day or night—no hold music or “press 1 for appointments.”',
  },
  {
    num: '02',
    title: 'Picks service, day, and time',
    text: 'The caller says what they need (checkup, facial, haircut, or consultation) and picks an available time.',
  },
  {
    num: '03',
    title: 'Shares name and phone number',
    text: 'The receptionist confirms every detail out loud and generates a unique Booking ID like ND-4821.',
  },
  {
    num: '04',
    title: 'Booking saved automatically',
    text: 'The appointment appears in your CRM dashboard and syncs to your Google Sheet right away.',
  },
];

const PRICING_PLANS = [
  {
    name: 'Starter',
    audience: 'For solo clinics and studios',
    price: '$79',
    cadence: 'per month (sample price)',
    features: [
      'Up to 300 answered calls / month',
      'English & Roman Urdu voice script',
      'Live appointment slot checking',
      'CRM dashboard + Google Sheets sync',
    ],
    highlighted: false,
  },
  {
    name: 'Growth',
    audience: 'For busy clinics and salons',
    price: '$149',
    cadence: 'per month (sample price)',
    features: [
      'Up to 1,200 answered calls / month',
      'Custom services, prices & timings',
      'Full call transcripts & logs',
      'SMS / WhatsApp reminder workflow setup',
    ],
    highlighted: true,
  },
  {
    name: 'Multi-Branch',
    audience: 'For growing clinic chains',
    price: '$299',
    cadence: 'per month (sample price)',
    features: [
      'Multiple phone numbers & locations',
      'Shared customer history across desks',
      'Dedicated onboarding & script tuning',
      'Priority support & custom integrations',
    ],
    highlighted: false,
  },
];

const FAQS = [
  {
    q: 'Do my customers need to install an app?',
    a: 'No. Customers simply call your clinic or salon phone number like they always do. In this website demo, you can test the exact conversation flow right inside your browser.',
  },
  {
    q: 'Can it handle both English and Roman Urdu?',
    a: 'Yes. You can switch between English + Roman Urdu, English only, or Roman Urdu friendly phrasing inside the Live Call Demo and hear how natural the booking feels.',
  },
  {
    q: 'Where do bookings go after a call finishes?',
    a: 'Every completed call creates a real appointment with a Booking ID in your CRM dashboard and posts the booking details to your connected Google Sheets Web App URL.',
  },
  {
    q: 'Can I change my services, prices, and timings later?',
    a: 'Yes. The owner dashboard lets you add services, update prices or durations, and edit open time slots in plain English—no developer needed.',
  },
  {
    q: 'Are the prices shown above final?',
    a: 'Those are placeholder sample prices to show how monthly plans can be structured. Final pricing depends on your call volume and reminder channels.',
  },
];

export function HomePage({ onNavigate }: HomePageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="w-full">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#D4AF37] mb-3">
              24/7 AI Receptionist for Clinics &amp; Salons
            </p>
            <h1 className="font-display text-balance text-[clamp(2.25rem,4.4vw,3.75rem)] font-semibold leading-[1.08] text-white mb-5">
              Never miss another client call or booking.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl mb-8">
              NoorDesk answers your clinic or salon phone calls day and night in English
              and Roman Urdu, checks open appointment slots, books clients, and saves
              every booking to your CRM and Google Sheet.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-5">
              <button
                type="button"
                onClick={() => onNavigate('/demo')}
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base transition-colors cursor-pointer"
              >
                <PhoneCall className="w-5 h-5" aria-hidden="true" />
                <span>Start Live Call Demo</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/services')}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl text-slate-200 hover:text-teal-300 font-medium text-base transition-colors cursor-pointer"
              >
                <span>View Services</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-64 sm:h-80 lg:h-full lg:min-h-[420px] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0E141B]">
              <SafeImage
                src={MEDIA_ASSETS.heroReception}
                alt="Modern dark luxury clinic and salon reception desk with warm gold and soft teal lighting"
                className="w-full h-full object-cover"
                fallbackLabel="NoorDesk Clinic & Salon Reception"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#080C10]/90 via-[#080C10]/20 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute bottom-0 left-0 right-0 p-5 sm:p-6">
                <p className="text-xs font-medium text-teal-300 mb-1">
                  Sample Booking Flow
                </p>
                <p className="text-sm sm:text-base text-white font-medium">
                  “Assalam-o-Alaikum! Would you like to book a checkup, facial, haircut,
                  or consultation today?”
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Clean 4-column summary strip below hero split */}
        <div className="mt-10 pt-8 border-t border-white/[0.08] grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8">
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-white tabular-nums">
              24 / 7
            </div>
            <div className="text-sm text-slate-400 mt-1">
              Answers calls after closing hours
            </div>
          </div>
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-white tabular-nums">
              &lt; 2 min
            </div>
            <div className="text-sm text-slate-400 mt-1">
              Typical booking call duration
            </div>
          </div>
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-[#D4AF37]">
              2 Languages
            </div>
            <div className="text-sm text-slate-400 mt-1">
              English &amp; Roman Urdu ready
            </div>
          </div>
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-teal-300">
              CRM + Sheet
            </div>
            <div className="text-sm text-slate-400 mt-1">
              Automatic booking sync
            </div>
          </div>
        </div>
      </section>

      {/* Features (Asymmetric Bento) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.06]">
        <div className="max-w-2xl mb-10">
          <p className="text-sm font-medium text-teal-300 mb-2">Features</p>
          <h2 className="font-display text-balance text-3xl sm:text-4xl font-semibold text-white">
            Built for busy front desks and non-technical owners
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <article
                key={feature.number}
                className={`rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 sm:p-8 flex flex-col justify-between ${
                  feature.wide ? 'md:col-span-2' : 'md:col-span-1'
                }`}
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="font-mono-tabular text-sm text-[#D4AF37]">
                    {feature.number}
                  </span>
                  <Icon className="w-5 h-5 text-teal-400" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-display text-xl sm:text-2xl font-semibold text-white mb-2">
                    {feature.title}
                  </h3>
                  <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                    {feature.description}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.06]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="max-w-xl">
            <p className="text-sm font-medium text-[#D4AF37] mb-2">How it works</p>
            <h2 className="font-display text-balance text-3xl sm:text-4xl font-semibold text-white">
              From ringing phone to confirmed booking in four simple steps
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/demo')}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-lg border border-teal-500/40 text-teal-300 hover:bg-teal-500/10 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Test the flow now</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {STEPS.map((step) => (
            <div key={step.num} className="pt-5 border-t border-white/15">
              <div className="font-mono-tabular text-sm text-teal-300 mb-3">
                Step {step.num}
              </div>
              <h3 className="font-display text-lg font-semibold text-white mb-2">
                {step.title}
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">{step.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Placeholder */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.06]">
        <div className="max-w-2xl mb-10">
          <p className="text-sm font-medium text-teal-300 mb-2">
            Simple pricing (placeholder)
          </p>
          <h2 className="font-display text-balance text-3xl sm:text-4xl font-semibold text-white mb-3">
            Plans that grow with your appointment book
          </h2>
          <p className="text-sm sm:text-base text-slate-400">
            Example monthly rates shown below. Final quotes can be customized for your
            clinic or salon call volume.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {PRICING_PLANS.map((plan) => (
            <div
              key={plan.name}
              className={`rounded-2xl border p-6 sm:p-8 flex flex-col ${
                plan.highlighted
                  ? 'border-[#14B8A6]/60 bg-[#0F1B1D]'
                  : 'border-white/[0.08] bg-[#0E141B]'
              }`}
            >
              <div className="mb-6">
                <h3 className="font-display text-xl font-semibold text-white">
                  {plan.name}
                </h3>
                <p className="text-sm text-slate-400 mt-1">{plan.audience}</p>
              </div>
              <div className="mb-6 pb-6 border-b border-white/[0.08]">
                <span className="font-display text-4xl font-semibold text-white tabular-nums">
                  {plan.price}
                </span>
                <span className="block text-xs text-slate-400 mt-1">{plan.cadence}</span>
              </div>
              <ul className="space-y-3 text-sm text-slate-300 flex-1 mb-8">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5 hidden" />
                    <span className="text-teal-400 mt-0.5" aria-hidden="true">
                      •
                    </span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => onNavigate(plan.highlighted ? '/demo' : '/contact')}
                className={`min-h-[48px] w-full rounded-xl font-semibold text-sm transition-colors cursor-pointer ${
                  plan.highlighted
                    ? 'bg-[#14B8A6] hover:bg-teal-400 text-[#041311]'
                    : 'border border-white/15 hover:border-white/35 text-white'
                }`}
              >
                {plan.highlighted ? 'Try Live Demo First' : 'Ask About This Plan'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-14 sm:py-20 border-t border-white/[0.06]">
        <div className="mb-8">
          <p className="text-sm font-medium text-[#D4AF37] mb-2">Common questions</p>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white">
            Frequently asked questions
          </h2>
        </div>

        <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full min-h-[60px] py-4 flex items-center justify-between gap-4 text-left cursor-pointer group"
                >
                  <span className="text-base sm:text-lg font-medium text-white group-hover:text-teal-300 transition-colors">
                    {item.q}
                  </span>
                  <ChevronDown
                    className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-teal-400' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="pb-5 pr-6 text-sm sm:text-base text-slate-300 leading-relaxed animate-fade-up">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-8">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-8 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-xl">
            <h2 className="font-display text-balance text-2xl sm:text-3xl font-semibold text-white mb-2">
              Hear the receptionist book an appointment right now
            </h2>
            <p className="text-sm sm:text-base text-slate-300">
              Start a simulated phone call in your browser, speak or tap replies, and watch
              a real booking land in the CRM.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/demo')}
            className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] font-semibold text-base transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneCall className="w-5 h-5" aria-hidden="true" />
            <span>Open Live Call Demo</span>
          </button>
        </div>
      </section>
    </div>
  );
}
