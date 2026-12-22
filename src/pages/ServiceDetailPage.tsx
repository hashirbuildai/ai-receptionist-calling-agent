import { ArrowLeft, CalendarCheck, Check, Clock } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { ADVANCE_AMOUNT_PKR, formatPkr, getServiceTotalPkr } from '../lib/jazzcash';
import type { ServiceItem } from '../types';

interface ServiceDetailPageProps {
  slug: string;
  services: ServiceItem[];
  onNavigate: (path: string) => void;
}

export function ServiceDetailPage({ slug, services, onNavigate }: ServiceDetailPageProps) {
  const service = services.find((s) => s.slug === slug);

  if (!service) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <h1 className="font-display text-3xl font-semibold text-white mb-3">
          Service not found
        </h1>
        <p className="text-slate-400 mb-6">
          We couldn’t find that treatment page. Browse all available salon and clinic
          services below.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/services')}
          className="min-h-[48px] px-6 rounded-xl bg-[#14B8A6] text-[#041311] font-semibold text-sm cursor-pointer"
        >
          View All Services
        </button>
      </div>
    );
  }

  const totalPkr = getServiceTotalPkr(service.price);
  const benefits = service.benefits?.length
    ? service.benefits
    : [
        'Performed by trained salon & clinic specialists',
        'Clean, calm, hygienic private suite',
        'Clear pricing with zero hidden fees',
        'Reserve your preferred time with Rs 500 advance',
      ];

  const related = services.filter((s) => s.active && s.id !== service.id).slice(0, 3);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <button
        type="button"
        onClick={() => onNavigate('/services')}
        className="inline-flex items-center gap-2 min-h-[44px] text-sm text-slate-300 hover:text-teal-300 mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to Services</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6">
          <div className="rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0E141B] aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[380px]">
            <SafeImage
              src={service.imageUrl}
              alt={service.name}
              fallbackLabel={service.name}
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-sm font-medium text-[#D4AF37] mb-2">
            {service.category} Treatment
          </p>
          <h1 className="font-display text-balance text-[clamp(2rem,4vw,3.1rem)] font-semibold text-white mb-4">
            {service.name}
          </h1>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-5 pb-5 border-b border-white/[0.08]">
            <div>
              <span className="text-xs text-slate-400 block">Price</span>
              <span className="font-display text-2xl font-semibold text-[#D4AF37] tabular-nums">
                {formatPkr(totalPkr)}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Duration</span>
              <span className="inline-flex items-center gap-1.5 text-base font-medium text-white">
                <Clock className="w-4 h-4 text-teal-400" aria-hidden="true" />
                {service.durationMins} minutes
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-400 block">Booking Deposit</span>
              <span className="text-base font-medium text-teal-300">
                {formatPkr(ADVANCE_AMOUNT_PKR)} advance
              </span>
            </div>
          </div>

          <p className="text-base text-slate-300 leading-relaxed mb-6">
            {service.description}
          </p>

          <div className="mb-6">
            <h2 className="font-display text-base font-semibold text-white mb-3">
              Benefits &amp; What’s Included
            </h2>
            <ul className="space-y-2.5 text-sm sm:text-base text-slate-200">
              {benefits.map((b) => (
                <li key={b} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-teal-400 shrink-0 mt-1" aria-hidden="true" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mb-7">
            <p className="text-xs text-slate-400 mb-1.5">Available Daily Slots</p>
            <p className="font-mono-tabular text-xs sm:text-sm text-slate-200 leading-relaxed">
              {service.availableSlots.join('  ·  ')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(`/demo?service=${service.slug}`)}
            className="inline-flex items-center justify-center gap-2 min-h-[54px] w-full sm:w-auto px-8 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base transition-colors cursor-pointer"
          >
            <CalendarCheck className="w-5 h-5" aria-hidden="true" />
            <span>Book This Service</span>
          </button>
        </div>
      </div>

      {/* Related Services */}
      <section className="mt-16 pt-12 border-t border-white/[0.06]">
        <h2 className="font-display text-2xl font-semibold text-white mb-6">
          Other popular treatments
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          {related.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(`/services/${item.slug}`)}
              className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-5 text-left hover:border-teal-500/50 transition-colors cursor-pointer"
            >
              <div className="text-xs text-slate-400 mb-1">
                {item.category} · {item.durationMins} mins
              </div>
              <div className="font-display text-lg font-semibold text-white mb-1">
                {item.name}
              </div>
              <div className="font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                {formatPkr(getServiceTotalPkr(item.price))}
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
