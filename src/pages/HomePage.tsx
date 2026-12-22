import { ArrowRight, CalendarCheck, Clock, MapPin, Phone, Star } from 'lucide-react';
import { BUSINESS_INFO, MEDIA_ASSETS } from '../config';
import { SafeImage } from '../components/SafeImage';
import { formatPkr, getServiceTotalPkr } from '../lib/jazzcash';
import type { ServiceItem } from '../types';

interface HomePageProps {
  services: ServiceItem[];
  onNavigate: (path: string) => void;
}

const STYLISTS = [
  {
    initials: 'HR',
    name: 'Hira Rashid',
    role: 'Creative Hair Director',
    specialty: 'Precision cuts, balayage, and hair repair',
  },
  {
    initials: 'SA',
    name: 'Dr. Sana Anwar',
    role: 'Skin & Aesthetic Specialist',
    specialty: 'Signature facials, checkups, and glow plans',
  },
  {
    initials: 'ZM',
    name: 'Zoya Mahmood',
    role: 'Lead Bridal Makeup Artist',
    specialty: 'Nikah, barat, and soft HD glam',
  },
  {
    initials: 'AT',
    name: 'Amna Tariq',
    role: 'Nail & Spa Therapist',
    specialty: 'Manicure, pedicure, and relaxing hair spa',
  },
];

const GALLERY_ITEMS = [
  {
    src: MEDIA_ASSETS.heroReception,
    alt: 'Noor Salon & Studio reception lounge with brushed brass and teal lighting',
    caption: 'Reception Lounge',
  },
  {
    src: MEDIA_ASSETS.salonStudio,
    alt: 'Modern styling mirrors and walnut stations inside Noor Salon',
    caption: 'Hair Styling Studio',
  },
  {
    src: MEDIA_ASSETS.facialSuite,
    alt: 'Calm private facial and skincare suite with soft warm sconces',
    caption: 'Private Facial Suite',
  },
  {
    src: MEDIA_ASSETS.clinicConsult,
    alt: 'Private consultation room for skincare and bridal planning',
    caption: 'Consultation Room',
  },
];

const REVIEWS = [
  {
    name: 'Ayesha Malik',
    service: 'Signature Facial',
    quote:
      'I booked at 11 PM using the AI receptionist and got a confirmed slot for the next evening. Zero waiting, super clean studio, and my skin looked glowing.',
  },
  {
    name: 'Bilal Siddiqui',
    service: 'Haircut & Hair Spa',
    quote:
      'Very easy to talk in Roman Urdu and confirm with Rs 500 JazzCash advance. Everything was ready on time when I walked in.',
  },
  {
    name: 'Maham Farooq',
    service: 'Bridal Makeup',
    quote:
      'Zoya did my nikah makeup exactly how I wanted—soft, fresh, and long-lasting all night. The entire team is calm and welcoming.',
  },
];

const OFFERS = [
  {
    label: 'First Visit Offer',
    title: 'Haircut + Hair Spa Bundle',
    detail: 'Save Rs 1,500 when you book both treatments together.',
    price: 'Rs 9,000',
    slug: 'haircut',
  },
  {
    label: 'Bridal Prep Package',
    title: 'Signature Facial + Mani-Pedi',
    detail: 'Complete pre-event glow session with private consultation included.',
    price: 'Rs 11,500',
    slug: 'signature-facial',
  },
  {
    label: 'Weekday Special',
    title: 'Private Skin Consultation',
    detail: 'Complimentary shade & routine guide with any facial booking.',
    price: 'Rs 3,500',
    slug: 'consultation',
  },
];

export function HomePage({ services, onNavigate }: HomePageProps) {
  const activeServices = services.filter((s) => s.active);

  return (
    <div className="w-full">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#D4AF37] mb-3">
              {BUSINESS_INFO.address} · Powered by {BUSINESS_INFO.poweredBy}
            </p>
            <h1 className="font-display text-balance text-[clamp(2.1rem,4.6vw,3.75rem)] font-semibold leading-[1.08] text-white mb-5">
              Modern hair, skin &amp; bridal care—booked in minutes.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl mb-8">
              Welcome to {BUSINESS_INFO.name}. Relax with expert stylists and skin
              specialists, and reserve your slot anytime by calling or chatting with our
              24/7 AI receptionist in English or Roman Urdu.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/demo')}
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base transition-colors cursor-pointer"
              >
                <CalendarCheck className="w-5 h-5" aria-hidden="true" />
                <span>Get Appointment</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/demo')}
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-7 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] font-semibold text-base transition-colors cursor-pointer"
              >
                <span>Book Now</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-64 sm:h-80 lg:h-full lg:min-h-[420px] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0E141B]">
              <SafeImage
                src={MEDIA_ASSETS.heroReception}
                alt="Noor Salon & Studio luxury dark slate reception desk with gold and teal lighting"
                className="w-full h-full object-cover"
                fallbackLabel={BUSINESS_INFO.name}
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#080C10]/85 via-[#080C10]/20 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute bottom-0 left-0 right-0 p-5 sm:p-6">
                <p className="text-xs font-medium text-teal-300 mb-1">
                  Instant Booking Available
                </p>
                <p className="text-sm sm:text-base text-white font-medium">
                  Call or chat with Noor anytime to check open slots and confirm with Rs
                  500 advance.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Clean 4-column summary strip */}
        <div className="mt-10 pt-8 border-t border-white/[0.08] grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-white tabular-nums">
              8+
            </div>
            <div className="text-sm text-slate-400 mt-1">Salon &amp; clinic treatments</div>
          </div>
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-white tabular-nums">
              9 AM – 9 PM
            </div>
            <div className="text-sm text-slate-400 mt-1">Open every day of the week</div>
          </div>
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-[#D4AF37]">
              Rs 500
            </div>
            <div className="text-sm text-slate-400 mt-1">Advance secures your slot</div>
          </div>
          <div>
            <div className="font-display text-2xl sm:text-3xl font-semibold text-teal-300">
              24 / 7 AI
            </div>
            <div className="text-sm text-slate-400 mt-1">Instant phone &amp; chat desk</div>
          </div>
        </div>
      </section>

      {/* Services Showcase (links to /services/:slug) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 border-t border-white/[0.06]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-sm font-medium text-teal-300 mb-1">Our Menu</p>
            <h2 className="font-display text-[clamp(1.65rem,3vw,2.5rem)] font-semibold text-white">
              Signature Services
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/services')}
            className="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-[#D4AF37] hover:text-[#E5C158] cursor-pointer self-start sm:self-auto"
          >
            <span>Explore all services</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {activeServices.slice(0, 8).map((service) => (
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
              <div className="p-5 flex flex-col flex-1">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1.5">
                  <span>
                    {service.category} · {service.durationMins}m
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#D4AF37]">
                    {formatPkr(getServiceTotalPkr(service.price))}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(`/services/${service.slug}`)}
                  className="text-left font-display text-lg font-semibold text-white hover:text-teal-300 transition-colors cursor-pointer mb-2"
                >
                  {service.name}
                </button>
                <p className="text-xs sm:text-sm text-slate-400 line-clamp-2 flex-1 mb-4">
                  {service.description}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(`/demo?service=${service.slug}`)}
                  className="min-h-[44px] w-full rounded-xl border border-teal-500/40 text-teal-200 hover:bg-teal-500/15 text-sm font-semibold transition-colors cursor-pointer"
                >
                  Book Now
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Offers Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 border-t border-white/[0.06]">
        <div className="mb-8">
          <p className="text-sm font-medium text-[#D4AF37] mb-1">Seasonal Offers</p>
          <h2 className="font-display text-[clamp(1.65rem,3vw,2.5rem)] font-semibold text-white">
            Value packages for your next visit
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {OFFERS.map((offer) => (
            <div
              key={offer.title}
              className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 flex flex-col justify-between gap-5"
            >
              <div>
                <p className="text-xs font-medium text-teal-300 mb-2">{offer.label}</p>
                <h3 className="font-display text-xl font-semibold text-white mb-2">
                  {offer.title}
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">{offer.detail}</p>
              </div>
              <div className="flex items-center justify-between gap-3 pt-4 border-t border-white/[0.06]">
                <span className="font-display text-xl font-semibold text-[#D4AF37] tabular-nums">
                  {offer.price}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(`/demo?service=${offer.slug}`)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] text-sm font-semibold cursor-pointer"
                >
                  Book Offer
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Stylists Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 border-t border-white/[0.06]">
        <div className="mb-8">
          <p className="text-sm font-medium text-teal-300 mb-1">Meet the Team</p>
          <h2 className="font-display text-[clamp(1.65rem,3vw,2.5rem)] font-semibold text-white">
            Senior Stylists &amp; Specialists
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {STYLISTS.map((person) => (
            <div
              key={person.name}
              className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6"
            >
              <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#14B8A6] to-[#D4AF37] text-[#061110] font-display font-bold text-lg flex items-center justify-center mb-4">
                {person.initials}
              </div>
              <h3 className="font-display text-lg font-semibold text-white">
                {person.name}
              </h3>
              <p className="text-xs font-medium text-[#D4AF37] mt-0.5 mb-2">
                {person.role}
              </p>
              <p className="text-sm text-slate-400 leading-relaxed">{person.specialty}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Gallery */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 border-t border-white/[0.06]">
        <div className="mb-8">
          <p className="text-sm font-medium text-[#D4AF37] mb-1">Inside the Studio</p>
          <h2 className="font-display text-[clamp(1.65rem,3vw,2.5rem)] font-semibold text-white">
            Gallery
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {GALLERY_ITEMS.map((item) => (
            <figure
              key={item.caption}
              className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0E141B] aspect-[16/10]"
            >
              <SafeImage
                src={item.src}
                alt={item.alt}
                fallbackLabel={item.caption}
                className="w-full h-full object-cover"
              />
              <figcaption className="absolute bottom-0 left-0 right-0 px-4 py-3 bg-gradient-to-t from-black/80 to-transparent text-sm font-medium text-white">
                {item.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* Reviews */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 border-t border-white/[0.06]">
        <div className="mb-8">
          <p className="text-sm font-medium text-teal-300 mb-1">Client Reviews</p>
          <h2 className="font-display text-[clamp(1.65rem,3vw,2.5rem)] font-semibold text-white">
            What our guests say
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {REVIEWS.map((review) => (
            <article
              key={review.name}
              className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-1 text-[#D4AF37] mb-3" aria-label="5 out of 5 stars">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="w-4 h-4 fill-[#D4AF37]" aria-hidden="true" />
                  ))}
                </div>
                <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                  “{review.quote}”
                </p>
              </div>
              <div className="text-xs text-slate-400 pt-3 border-t border-white/[0.06]">
                <span className="font-semibold text-white">{review.name}</span> ·{' '}
                {review.service}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Timings & Location */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 border-t border-white/[0.06]">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-sm font-medium text-[#D4AF37]">Timings &amp; Location</p>
            <h2 className="font-display text-[clamp(1.65rem,3vw,2.3rem)] font-semibold text-white">
              Ready for your next appointment?
            </h2>
            <div className="space-y-2.5 text-sm sm:text-base text-slate-300">
              <p className="flex items-center gap-2.5">
                <MapPin className="w-5 h-5 text-teal-400 shrink-0" aria-hidden="true" />
                <span>{BUSINESS_INFO.address}</span>
              </p>
              <p className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 text-[#D4AF37] shrink-0" aria-hidden="true" />
                <span>
                  {BUSINESS_INFO.hours} · {BUSINESS_INFO.aiHours}
                </span>
              </p>
              <p className="flex items-center gap-2.5">
                <Phone className="w-5 h-5 text-teal-400 shrink-0" aria-hidden="true" />
                <span className="font-mono-tabular">{BUSINESS_INFO.phoneDisplay}</span>
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/demo')}
              className="min-h-[52px] w-full rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base cursor-pointer"
            >
              Book Now with AI Receptionist
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/check-booking')}
              className="min-h-[48px] w-full rounded-xl border border-white/15 hover:border-teal-400 text-white font-medium text-sm cursor-pointer"
            >
              Check Your Existing Booking
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
