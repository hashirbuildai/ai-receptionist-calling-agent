import { useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { SafeImage } from '../components/SafeImage';
import { formatCurrency } from '../data/seed';
import type { RoutePath, ServiceItem } from '../types';

interface ServicesPageProps {
  services: ServiceItem[];
  onNavigate: (path: RoutePath) => void;
}

export function ServicesPage({ services, onNavigate }: ServicesPageProps) {
  const [category, setCategory] = useState<'All' | 'Clinic' | 'Salon'>('All');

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
            Services &amp; Timings
          </p>
          <h1 className="font-display text-balance text-3xl sm:text-5xl font-semibold text-white mb-3">
            Clinic &amp; salon treatments you can book by phone
          </h1>
          <p className="text-base text-slate-300">
            Every price and time slot below is connected to the live booking schedule.
            Call our AI receptionist anytime to reserve your spot.
          </p>
        </div>

        {/* Interactive segmented filter control */}
        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0E141B] border border-white/[0.08] self-start md:self-auto"
          role="group"
          aria-label="Filter services by category"
        >
          {(['All', 'Clinic', 'Salon'] as const).map((option) => {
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
            className="min-h-[44px] px-5 rounded-lg border border-white/15 text-sm font-medium text-white hover:border-white/35 transition-colors cursor-pointer"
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
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#131B24]">
                <SafeImage
                  src={service.imageUrl}
                  alt={service.name}
                  fallbackLabel={service.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-6 flex flex-col flex-1">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-2">
                  <span>
                    {service.category} · {service.durationMins} mins
                  </span>
                  <span className="font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                    {formatCurrency(service.price)}
                  </span>
                </div>

                <h2 className="font-display text-xl font-semibold text-white mb-2">
                  {service.name}
                </h2>

                <p className="text-sm text-slate-300 leading-relaxed mb-5 flex-1">
                  {service.description}
                </p>

                <div className="pt-4 border-t border-white/[0.06] mb-5">
                  <p className="text-xs text-slate-400 mb-1.5">Daily timings</p>
                  <p className="font-mono-tabular text-xs text-slate-200 leading-relaxed">
                    {service.availableSlots.join('  ·  ')}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate('/demo')}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-sm transition-colors cursor-pointer"
                >
                  <PhoneCall className="w-4 h-4" aria-hidden="true" />
                  <span>Book by Live Call</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
