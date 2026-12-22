import { useState } from 'react';
import { ArrowRight, CalendarCheck } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { formatPkr, getServiceTotalPkr } from '../lib/jazzcash';
import type { ServiceItem } from '../types';

interface ServicesPageProps {
  services: ServiceItem[];
  onNavigate: (path: string) => void;
}

export function ServicesPage({ services, onNavigate }: ServicesPageProps) {
  const [category, setCategory] = useState<'All' | 'Salon' | 'Clinic'>('All');

  const activeServices = services.filter((service) => service.active);
  const filtered =
    category === 'All'
      ? activeServices
      : activeServices.filter((service) => service.category === category);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-[#D4AF37] mb-2">
            Salon &amp; Clinic Menu
          </p>
          <h1 className="font-display text-balance text-[clamp(1.9rem,4vw,3rem)] font-semibold text-white mb-3">
            Explore our services &amp; book your slot
          </h1>
          <p className="text-base text-slate-300">
            Tap any service to view full details, benefits, duration, and available daily
            timings—or book directly with our AI receptionist.
          </p>
        </div>

        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0E141B] border border-white/[0.08] self-start md:self-auto"
          role="group"
          aria-label="Filter services by category"
        >
          {(['All', 'Salon', 'Clinic'] as const).map((option) => {
            const active = category === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setCategory(option)}
                className={`min-h-[44px] px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#14B8A6] text-[#041311]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-10 text-center">
          <p className="text-base text-slate-300 mb-4">
            No active services found in this category yet.
          </p>
          <button
            type="button"
            onClick={() => setCategory('All')}
            className="min-h-[44px] px-5 rounded-lg border border-white/15 text-sm font-medium text-white hover:border-white/35 cursor-pointer"
          >
            Show All Services
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((service) => (
            <article
              key={service.id}
              className="rounded-2xl border border-white/[0.08] bg-[#0E141B] overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => onNavigate(`/services/${service.slug}`)}
                className="aspect-[4/3] w-full overflow-hidden bg-[#131B24] block cursor-pointer"
              >
                <SafeImage
                  src={service.imageUrl}
                  alt={service.name}
                  fallbackLabel={service.name}
                  className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                />
              </button>

              <div className="p-6 flex flex-col flex-1">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                  <span>
                    {service.category} · {service.durationMins} mins
                  </span>
                  <span className="font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                    {formatPkr(getServiceTotalPkr(service.price))}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(`/services/${service.slug}`)}
                  className="text-left font-display text-xl font-semibold text-white hover:text-teal-300 transition-colors cursor-pointer mb-2"
                >
                  {service.name}
                </button>

                <p className="text-sm text-slate-300 leading-relaxed mb-5 flex-1">
                  {service.description}
                </p>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-4 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/demo?service=${service.slug}`)}
                    className="inline-flex items-center justify-center gap-2 min-h-[46px] flex-1 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-sm cursor-pointer"
                  >
                    <CalendarCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Book This Service</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/services/${service.slug}`)}
                    className="inline-flex items-center justify-center gap-1 min-h-[46px] px-4 rounded-xl border border-white/15 hover:border-white/35 text-sm font-medium text-white cursor-pointer"
                  >
                    <span>Details</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
