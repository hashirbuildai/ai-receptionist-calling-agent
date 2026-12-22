import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { BUSINESS_INFO } from '../config';
import { formatReadableDate, getOffsetDateISO } from '../data/seed';
import { ADVANCE_AMOUNT_PKR, formatPkr, getServiceTotalPkr } from '../lib/jazzcash';
import type { CrmStore } from '../store/crmStore';
import type {
  Appointment,
  ChatLanguageMode,
  ServiceItem,
  SheetSyncResult,
  TranscriptMessage,
} from '../types';

interface DemoChatPageProps {
  store: CrmStore;
  preselectedServiceSlug?: string | null;
  onNavigate: (path: string) => void;
}

type ConversationStep =
  | 'ask_service'
  | 'ask_day'
  | 'offer_slots'
  | 'ask_name'
  | 'ask_phone'
  | 'confirm'
  | 'payment_choice'
  | 'cancelled';

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function makeMessage(sender: TranscriptMessage['sender'], text: string): TranscriptMessage {
  return {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sender,
    text,
    timestamp: nowTimeLabel(),
  };
}

function matchService(text: string, services: ServiceItem[]): ServiceItem | null {
  const lower = text.toLowerCase();
  const active = services.filter((s) => s.active);

  for (const s of active) {
    if (lower.includes(s.name.toLowerCase()) || lower.includes(s.slug.replace(/-/g, ' '))) {
      return s;
    }
  }

  const keywordMap: Array<{ terms: string[]; matchSlugs: string[] }> = [
    { terms: ['bridal', 'shaadi', 'nikah', 'barat', 'makeup', 'dulhan'], matchSlugs: ['bridal-makeup'] },
    { terms: ['manicure', 'pedicure', 'mani', 'pedi', 'nails', 'nail'], matchSlugs: ['manicure-pedicure'] },
    { terms: ['hair color', 'color', 'colour', 'dye', 'highlight', 'balayage', 'rang'], matchSlugs: ['hair-color'] },
    { terms: ['hair spa', 'spa', 'keratin', 'frizz', 'repair'], matchSlugs: ['hair-spa'] },
    { terms: ['facial', 'skin', 'chehra', 'cleanup', 'clean up', 'glow'], matchSlugs: ['signature-facial'] },
    { terms: ['haircut', 'hair cut', 'cut', 'bal', 'baar', 'styling', 'cutting'], matchSlugs: ['haircut'] },
    { terms: ['checkup', 'check up', 'doctor', 'health', 'screening'], matchSlugs: ['general-checkup'] },
    { terms: ['consult', 'consultation', 'advice', 'mashwara', 'specialist'], matchSlugs: ['consultation'] },
  ];

  for (const entry of keywordMap) {
    if (entry.terms.some((term) => lower.includes(term))) {
      const found = active.find((s) => entry.matchSlugs.includes(s.slug));
      if (found) return found;
    }
  }
  return null;
}

function matchDateISO(text: string): { iso: string; label: string } | null {
  const lower = text.toLowerCase();
  if (
    lower.includes('parso') ||
    lower.includes('parson') ||
    lower.includes('day after') ||
    lower.includes('2 days') ||
    lower.includes('do din baad')
  ) {
    const iso = getOffsetDateISO(2);
    return { iso, label: formatReadableDate(iso) };
  }
  if (lower.includes('today') || lower.includes('aaj')) {
    return { iso: getOffsetDateISO(0), label: 'Today' };
  }
  if (lower.includes('tomorrow') || lower.includes('kal')) {
    return { iso: getOffsetDateISO(1), label: 'Tomorrow' };
  }
  if (lower.includes('weekend') || lower.includes('saturday')) {
    const d = new Date();
    const diff = (6 - d.getDay() + 7) % 7 || 7;
    const iso = getOffsetDateISO(diff);
    return { iso, label: formatReadableDate(iso) };
  }
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  for (let i = 0; i < weekdays.length; i++) {
    if (lower.includes(weekdays[i])) {
      const d = new Date();
      const diff = (i - d.getDay() + 7) % 7 || 7;
      const iso = getOffsetDateISO(diff);
      return { iso, label: formatReadableDate(iso) };
    }
  }
  if (
    lower.includes('evening') ||
    lower.includes('shaam') ||
    lower.includes('morning') ||
    lower.includes('subah')
  ) {
    return { iso: getOffsetDateISO(0), label: 'Today' };
  }
  return null;
}

function matchSlot(text: string, slots: string[]): string | null {
  const clean = text.toLowerCase().replace(/\s+/g, '');
  for (const slot of slots) {
    const sClean = slot.toLowerCase().replace(/\s+/g, '');
    if (clean.includes(sClean)) return slot;
    const [hourPart] = slot.split(':');
    const hourNum = String(parseInt(hourPart, 10));
    const isPm = slot.includes('PM');
    const hourPattern = new RegExp(`\\b${parseInt(hourPart, 10)}(?::(\\d{2}))?\\s*(am|pm)?\\b`, 'i');
    const m = text.match(hourPattern);
    if (m) {
      const userAmPm = m[2]?.toLowerCase();
      if (!userAmPm || (isPm ? userAmPm === 'pm' : userAmPm === 'am')) {
        if (!m[1] || slot.includes(`:${m[1]}`)) {
          return slot;
        }
      }
    }
    if (clean === hourNum) return slot;
  }
  return null;
}

function isRescheduleIntent(text: string): boolean {
  const lower = text.toLowerCase();
  return [
    'kal nahi',
    'aaj nahi',
    'reschedule',
    'change day',
    'change time',
    'time badal',
    'din badal',
    'shift',
    'move my',
    'instead of',
    'nahi parso',
    'parso kar',
  ].some((k) => lower.includes(k));
}

function detectFreeQaAnswer(
  text: string,
  services: ServiceItem[],
  selectedService: ServiceItem | null,
  mode: ChatLanguageMode
): string | null {
  const lower = text.toLowerCase();
  const active = services.filter((s) => s.active);

  if (
    ['price', 'fee', 'fees', 'kitna', 'kitne', 'cost', 'charges', 'rate', 'how much'].some((k) =>
      lower.includes(k)
    )
  ) {
    const mentioned = matchService(text, active) || selectedService;
    if (mentioned) {
      const pkr = formatPkr(getServiceTotalPkr(mentioned.price));
      return mode === 'roman_urdu'
        ? `${mentioned.name} ki fee ${pkr} hai (${mentioned.durationMins} minutes). Sirf Rs ${ADVANCE_AMOUNT_PKR} advance se booking confirm hoti hai.`
        : `${mentioned.name} is ${pkr} (${mentioned.durationMins} mins). Only ${formatPkr(ADVANCE_AMOUNT_PKR)} advance is required to confirm your slot.`;
    }
    const list = active
      .slice(0, 4)
      .map((s) => `${s.name} ${formatPkr(getServiceTotalPkr(s.price))}`)
      .join(', ');
    return mode === 'roman_urdu'
      ? `Hamare rates: ${list}. Confirm karne ke liye Rs ${ADVANCE_AMOUNT_PKR} advance deposit hai.`
      : `Our popular rates are: ${list}. Confirm your booking with ${formatPkr(ADVANCE_AMOUNT_PKR)} advance.`;
  }

  if (['timing', 'timings', 'kab khulta', 'kab band', 'hours', 'open', 'close', 'waqt'].some((k) => lower.includes(k))) {
    return mode === 'roman_urdu'
      ? `Salon rozana subah 9 baje se raat 9 baje tak khulta hai (${BUSINESS_INFO.hours}). AI chat desk 24/7 active hai.`
      : `We are open daily, ${BUSINESS_INFO.hours}. Our AI chat desk is active 24/7.`;
  }

  if (['location', 'kahan', 'kidhar', 'address', 'where', 'map', 'jagah', 'gulberg'].some((k) => lower.includes(k))) {
    return mode === 'roman_urdu'
      ? `Hamara address hai: ${BUSINESS_INFO.address}. Parking available hai.`
      : `We are located at ${BUSINESS_INFO.address}. Free parking is available right outside.`;
  }

  if (['discount', 'kam karen', 'kam kar', 'offer', 'deal', 'sasta'].some((k) => lower.includes(k))) {
    return mode === 'roman_urdu'
      ? 'Hamare rates fixed hain, lekin salon package bundles available hain jaise Haircut + Hair Spa bundle.'
      : 'Our rates are fixed, though we offer bundle savings like the Haircut and Hair Spa package.';
  }

  if (['jazzcash', 'easypaisa', 'advance', 'deposit', 'card', 'bank', 'payment', 'pay'].some((k) => lower.includes(k))) {
    return mode === 'roman_urdu'
      ? `Booking confirm karne ke liye Rs ${ADVANCE_AMOUNT_PKR} advance JazzCash, Easypaisa, Card, ya Bank Transfer se pay karein.`
      : `To confirm your slot, pay ${formatPkr(ADVANCE_AMOUNT_PKR)} advance using JazzCash, Easypaisa, Card, or Bank Transfer.`;
  }

  if (['detail', 'details', 'kya hota', 'duration', 'kitni der', 'about', 'include'].some((k) => lower.includes(k))) {
    const mentioned = matchService(text, active) || selectedService;
    if (mentioned) {
      return `${mentioned.name} takes ${mentioned.durationMins} mins (${formatPkr(getServiceTotalPkr(mentioned.price))}). ${mentioned.description}`;
    }
    return 'We offer Signature Facial, Haircut, Hair Color, Manicure & Pedicure, Bridal Makeup, Hair Spa, Checkup, and Consultation.';
  }

  if (['parking', 'female', 'lady', 'walk in', 'walk-in'].some((k) => lower.includes(k))) {
    if (lower.includes('parking')) return 'Yes, complimentary client parking is available outside.';
    if (lower.includes('female') || lower.includes('lady')) return 'Yes, female stylists and skin specialists are available.';
    return 'Walk-ins are welcome, though booked appointments get zero waiting time.';
  }

  return null;
}

function getStepReminder(
  step: ConversationStep,
  selectedService: ServiceItem | null,
  selectedDateLabel: string,
  offeredSlots: string[],
  mode: ChatLanguageMode
): string {
  switch (step) {
    case 'ask_service':
      return mode === 'roman_urdu'
        ? 'Aap kaun si service book karna chahenge?'
        : 'Which service would you like to book?';
    case 'ask_day':
      return `Which day works best for ${selectedService?.name ?? 'your appointment'}?`;
    case 'offer_slots':
      return `For ${selectedDateLabel}, open slots are ${offeredSlots.slice(0, 4).join(', ')}. Which time should I book?`;
    case 'ask_name':
      return 'Apka naam kya hai? / What is your name?';
    case 'ask_phone':
      return 'Apka phone number kya hai? / What is your phone number?';
    case 'confirm':
      return 'Should I create this booking now? Yes or Cancel.';
    default:
      return '';
  }
}

function buildGreeting(service: ServiceItem | null, lang: ChatLanguageMode): string {
  if (service) {
    const pkr = formatPkr(getServiceTotalPkr(service.price));
    return lang === 'english'
      ? `Hello! I'm Noor. You selected ${service.name} (${pkr}). Which day would you like to come in—Today, Tomorrow, or day after tomorrow?`
      : `Assalam-o-Alaikum! Main Noor hoon. Aap ne ${service.name} (${pkr}) select kiya hai. Kis din aana chahenge? Today, tomorrow, ya parso?`;
  }
  return lang === 'english'
    ? `Hello! I'm Noor at ${BUSINESS_INFO.name}. Ask about prices, timings, or location—or pick a service below to book.`
    : `Assalam-o-Alaikum! Main Noor hoon, ${BUSINESS_INFO.name} se. Price, timing, ya location pooch sakte hain—ya neeche se service select karein.`;
}

export function DemoChatPage({
  store,
  preselectedServiceSlug,
  onNavigate,
}: DemoChatPageProps) {
  const preselectedService = useMemo(() => {
    if (!preselectedServiceSlug) return null;
    return store.services.find((s) => s.slug === preselectedServiceSlug) || null;
  }, [preselectedServiceSlug, store.services]);

  const [languageMode, setLanguageMode] = useState<ChatLanguageMode>('bilingual');
  const [step, setStep] = useState<ConversationStep>(() =>
    preselectedService ? 'ask_day' : 'ask_service'
  );
  const [transcript, setTranscript] = useState<TranscriptMessage[]>(() => [
    makeMessage('ai', buildGreeting(preselectedService, 'bilingual')),
  ]);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(
    preselectedService
  );
  const [selectedDateISO, setSelectedDateISO] = useState<string>(getOffsetDateISO(0));
  const [selectedDateLabel, setSelectedDateLabel] = useState<string>('Today');
  const [offeredSlots, setOfferedSlots] = useState<string[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');

  const [textInput, setTextInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [bookedAppointment, setBookedAppointment] = useState<Appointment | null>(null);
  const [sheetResult, setSheetResult] = useState<SheetSyncResult | null>(null);
  const [followUpLogged, setFollowUpLogged] = useState(false);
  const [showSummary, setShowSummary] = useState(false);

  const startedAtRef = useRef<number>(Date.now());
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const preselectAppliedRef = useRef<string | null>(preselectedServiceSlug ?? null);

  const elapsedSeconds = () => Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcript, bookedAppointment, step]);

  // If user navigates directly between /demo?service=a and /demo?service=b
  useEffect(() => {
    const incomingSlug = preselectedServiceSlug ?? null;
    if (incomingSlug !== preselectAppliedRef.current) {
      preselectAppliedRef.current = incomingSlug;
      startedAtRef.current = Date.now();
      setSelectedService(preselectedService);
      setStep(preselectedService ? 'ask_day' : 'ask_service');
      setSelectedDateISO(getOffsetDateISO(0));
      setSelectedDateLabel('Today');
      setOfferedSlots([]);
      setSelectedSlot('');
      setCustomerName('');
      setCustomerPhone('');
      setBookedAppointment(null);
      setSheetResult(null);
      setFollowUpLogged(false);
      setShowSummary(false);
      setTextInput('');
      setTranscript([makeMessage('ai', buildGreeting(preselectedService, languageMode))]);
    }
  }, [languageMode, preselectedService, preselectedServiceSlug]);

  const appendAi = useCallback((text: string) => {
    setTranscript((prev) => [...prev, makeMessage('ai', text)]);
  }, []);

  const resetChat = useCallback(
    (nextLang?: ChatLanguageMode) => {
      const lang = nextLang ?? languageMode;
      startedAtRef.current = Date.now();
      setSelectedService(preselectedService);
      setStep(preselectedService ? 'ask_day' : 'ask_service');
      setSelectedDateISO(getOffsetDateISO(0));
      setSelectedDateLabel('Today');
      setOfferedSlots([]);
      setSelectedSlot('');
      setCustomerName('');
      setCustomerPhone('');
      setBookedAppointment(null);
      setSheetResult(null);
      setFollowUpLogged(false);
      setShowSummary(false);
      setTextInput('');
      setTranscript([makeMessage('ai', buildGreeting(preselectedService, lang))]);
    },
    [languageMode, preselectedService]
  );

  const handleCloseChat = async () => {
    if (
      bookedAppointment &&
      bookedAppointment.status === 'Pending Payment' &&
      !followUpLogged &&
      step !== 'cancelled'
    ) {
      setFollowUpLogged(true);
      await store.markPendingPaymentFollowUp({
        bookingId: bookedAppointment.bookingId,
        note: `Chat closed before paying Rs ${ADVANCE_AMOUNT_PKR}. Follow-up reminder queued.`,
        transcript,
        durationSeconds: elapsedSeconds(),
      });
      setShowSummary(true);
      return;
    }

    if (!bookedAppointment && step !== 'cancelled' && transcript.length > 1) {
      store.recordEndedChat({
        callerName: customerName || 'Website Guest',
        callerPhone: customerPhone || 'Not provided',
        serviceRequested: selectedService?.name || 'Inquiry / Incomplete',
        durationSeconds: elapsedSeconds(),
        outcome: 'Ended Early',
        languageMode,
        sheetSyncStatus: 'local_only',
        transcript,
      });
    }

    onNavigate('/');
  };

  const createPendingBooking = async (latestTranscript: TranscriptMessage[]) => {
    if (!selectedService || isSaving) return;
    setIsSaving(true);
    try {
      const { appointment, syncResult } = await store.createBookingFromChat({
        customerName,
        phone: customerPhone,
        service: selectedService,
        date: selectedDateISO,
        time: selectedSlot,
        languageMode,
        durationSeconds: elapsedSeconds(),
        transcript: latestTranscript,
        source: 'AI Chat',
        initialStatus: 'Pending Payment',
      });

      setBookedAppointment(appointment);
      setSheetResult(syncResult);
      setStep('payment_choice');
      appendAi(
        languageMode === 'english'
          ? `Booking ${appointment.bookingId} is saved as Pending Payment. Tap Pay Now to pay ${formatPkr(ADVANCE_AMOUNT_PKR)} advance and confirm your slot.`
          : `Booking ${appointment.bookingId} Pending Payment par save ho gayi hai. Confirm karne ke liye Pay Now par tap karein aur ${formatPkr(ADVANCE_AMOUNT_PKR)} advance pay karein.`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handlePayNowClick = async () => {
    if (!bookedAppointment) return;
    setFollowUpLogged(true);
    await store.markPendingPaymentFollowUp({
      bookingId: bookedAppointment.bookingId,
      note: 'Guest opened JazzCash checkout from AI chat.',
      transcript,
      durationSeconds: elapsedSeconds(),
    });
    onNavigate(`/pay/${bookedAppointment.bookingId}`);
  };

  const handleCancelBookingClick = async () => {
    if (!bookedAppointment) {
      setStep('cancelled');
      appendAi('No problem—no booking was created.');
      return;
    }
    setFollowUpLogged(true);
    const res = await store.cancelBookingByCustomer(
      bookedAppointment.bookingId,
      'Customer cancelled booking in AI chat.'
    );
    setBookedAppointment({ ...bookedAppointment, status: 'Cancelled' });
    setSheetResult(res);
    setStep('cancelled');
    appendAi(
      languageMode === 'english'
        ? `Booking ${bookedAppointment.bookingId} has been cancelled.`
        : `Theek hai, booking ${bookedAppointment.bookingId} cancel kar di gayi hai.`
    );
  };

  const handleUserReply = async (rawInput: string) => {
    const text = rawInput.trim();
    if (!text || isSaving) return;

    setTextInput('');
    const userMsg = makeMessage('customer', text);
    const updatedTranscript = [...transcript, userMsg];
    setTranscript(updatedTranscript);
    const lower = text.toLowerCase();

    if (step === 'payment_choice') {
      if (lower.includes('pay')) {
        await handlePayNowClick();
        return;
      }
      if (lower.includes('cancel') || lower.includes('nahi')) {
        await handleCancelBookingClick();
        return;
      }
    }

    // Reschedule mid-flow (e.g. "kal nahi parso", "day after tomorrow")
    if (
      selectedService &&
      ['ask_day', 'offer_slots', 'ask_name', 'ask_phone', 'confirm'].includes(step) &&
      isRescheduleIntent(text)
    ) {
      const nextDate = matchDateISO(text);
      if (nextDate) {
        setSelectedDateISO(nextDate.iso);
        setSelectedDateLabel(nextDate.label);
        const slots = store.getAvailableSlots(selectedService.id, nextDate.iso);
        setOfferedSlots(slots);
        setSelectedSlot('');
        setStep('offer_slots');
        appendAi(
          `Moved to ${nextDate.label}. Open slots are ${slots.slice(0, 4).join(', ')}. Which time suits you?`
        );
        return;
      }
      const fallbackSlots =
        offeredSlots.length > 0
          ? offeredSlots
          : store.getAvailableSlots(selectedService.id, selectedDateISO);
      setOfferedSlots(fallbackSlots);
      setStep('offer_slots');
      appendAi(
        `No problem! For ${selectedDateLabel}, open slots are ${fallbackSlots.slice(0, 4).join(', ')}.`
      );
      return;
    }

    // Free Q&A mid-flow (never breaks step!)
    if (step !== 'ask_name' && step !== 'ask_phone') {
      const qaAnswer = detectFreeQaAnswer(text, store.services, selectedService, languageMode);
      const looksLikeQuestion =
        text.includes('?') ||
        [
          'price',
          'fee',
          'kitna',
          'kitne',
          'cost',
          'rate',
          'timing',
          'kab',
          'hours',
          'open',
          'close',
          'location',
          'kahan',
          'kidhar',
          'address',
          'discount',
          'kam kar',
          'offer',
          'detail',
          'kya hota',
          'parking',
          'female',
          'lady',
        ].some((k) => lower.includes(k));

      if (qaAnswer && (looksLikeQuestion || (step === 'ask_service' && !matchService(text, store.services)))) {
        const reminder = getStepReminder(
          step,
          selectedService,
          selectedDateLabel,
          offeredSlots,
          languageMode
        );
        appendAi(reminder ? `${qaAnswer} ${reminder}` : qaAnswer);
        return;
      }
    }

    if (step === 'ask_service') {
      const found = matchService(text, store.services);
      if (!found) {
        appendAi('Please pick a service like Signature Facial, Haircut, Hair Color, or Bridal Makeup.');
        return;
      }
      setSelectedService(found);
      setStep('ask_day');
      const pkr = formatPkr(getServiceTotalPkr(found.price));
      appendAi(
        languageMode === 'english'
          ? `Great choice, ${found.name} (${pkr}). Which day would you like—Today, Tomorrow, or day after tomorrow?`
          : `Bohat acha, ${found.name} (${pkr}). Kis din aana chahenge? Today, tomorrow, ya parso?`
      );
      return;
    }

    if (step === 'ask_day') {
      const matched = matchDateISO(text);
      const targetIso = matched?.iso ?? getOffsetDateISO(0);
      const targetLabel = matched?.label ?? text;
      setSelectedDateISO(targetIso);
      setSelectedDateLabel(targetLabel);
      const slots = selectedService
        ? store.getAvailableSlots(selectedService.id, targetIso)
        : ['10:00 AM', '11:30 AM', '02:30 PM', '04:00 PM'];
      setOfferedSlots(slots);
      setStep('offer_slots');
      appendAi(
        languageMode === 'english'
          ? `For ${targetLabel}, open times are ${slots.slice(0, 4).join(', ')}. Which slot works for you?`
          : `${targetLabel} ke liye khali slots hain: ${slots.slice(0, 4).join(', ')}. Kaun sa time book karein?`
      );
      return;
    }

    if (step === 'offer_slots') {
      const picked = matchSlot(text, offeredSlots);
      if (!picked) {
        appendAi(`Please choose one of these open times: ${offeredSlots.slice(0, 4).join(', ')}.`);
        return;
      }
      setSelectedSlot(picked);
      setStep('ask_name');
      appendAi('Apka naam kya hai? / What is your name?');
      inputRef.current?.focus();
      return;
    }

    if (step === 'ask_name') {
      const trimmedName = text.trim();
      if (trimmedName.length < 2) {
        appendAi('Please type your full name.');
        return;
      }
      setCustomerName(trimmedName);
      setStep('ask_phone');
      appendAi(
        languageMode === 'english'
          ? `Thank you, ${trimmedName}. Apka phone number kya hai? / What is your phone number?`
          : `Shukriya ${trimmedName}! Apka phone number kya hai? / What is your phone number?`
      );
      inputRef.current?.focus();
      return;
    }

    if (step === 'ask_phone') {
      const digits = text.replace(/\D/g, '');
      if (digits.length < 7) {
        appendAi('Please enter a valid phone number with at least 7 digits.');
        return;
      }
      setCustomerPhone(text);
      setStep('confirm');
      appendAi(
        languageMode === 'english'
          ? `Let me confirm: ${selectedService?.name} for ${customerName} on ${selectedDateLabel} at ${selectedSlot}, phone ${text}. Payment of ${formatPkr(ADVANCE_AMOUNT_PKR)} advance confirms your slot. Should I proceed?`
          : `Confirm karein: ${customerName}, ${selectedService?.name}, ${selectedDateLabel} ${selectedSlot}, number ${text}. ${formatPkr(ADVANCE_AMOUNT_PKR)} advance se booking confirm hoti hai. Proceed kar dun?`
      );
      return;
    }

    if (step === 'confirm') {
      if (lower.includes('cancel') || lower.includes('no') || lower.includes('nahi')) {
        setStep('cancelled');
        appendAi('Understood—no booking was created.');
        return;
      }
      if (lower.includes('change') || lower.includes('badal')) {
        setStep('offer_slots');
        appendAi(`Sure! Open slots are ${offeredSlots.slice(0, 4).join(', ')}.`);
        return;
      }
      await createPendingBooking(updatedTranscript);
    }
  };

  const handleTextSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleUserReply(textInput);
  };

  const activeServices = useMemo(() => store.services.filter((s) => s.active), [store.services]);

  // Quick buttons ONLY for services, days, slots, Yes/No, Pay Now, Cancel (NO names, NO phones, NO Pay Later)
  const quickButtons: Array<{
    label: string;
    action: () => void;
    tone?: 'primary' | 'gold' | 'danger' | 'default';
  }> = useMemo(() => {
    switch (step) {
      case 'ask_service':
        return activeServices.map((s) => ({
          label: s.name,
          action: () => void handleUserReply(s.name),
        }));
      case 'ask_day':
        return ['Today', 'Tomorrow', 'Day after tomorrow', 'This Saturday'].map((day) => ({
          label: day,
          action: () => void handleUserReply(day),
        }));
      case 'offer_slots':
        return offeredSlots.slice(0, 6).map((slot) => ({
          label: slot,
          action: () => void handleUserReply(slot),
        }));
      case 'confirm':
        return [
          { label: 'Yes, Book Now', action: () => void handleUserReply('Yes'), tone: 'primary' },
          { label: 'Cancel', action: () => void handleUserReply('Cancel'), tone: 'danger' },
        ];
      case 'payment_choice':
        return [
          {
            label: `Pay Now (${formatPkr(ADVANCE_AMOUNT_PKR)})`,
            action: () => void handlePayNowClick(),
            tone: 'gold',
          },
          {
            label: 'Cancel Booking',
            action: () => void handleCancelBookingClick(),
            tone: 'danger',
          },
        ];
      case 'cancelled':
        return [
          { label: 'Start New Booking', action: () => resetChat(), tone: 'primary' },
        ];
      default:
        return [];
    }
  }, [activeServices, offeredSlots, step, bookedAppointment, resetChat]);

  // Summary view shown only if guest taps Close while a Pending Payment booking exists
  if (showSummary && bookedAppointment) {
    return (
      <div
        className="fixed inset-0 h-[100dvh] z-50 bg-[#080C10] flex flex-col items-center justify-center px-4 py-8 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Booking saved summary"
      >
        <div className="w-full max-w-md rounded-2xl border border-teal-500/40 bg-[#0D1A1C] p-6 animate-fade-up">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <p className="text-xs font-medium text-[#D4AF37] mb-1">
                Status: {bookedAppointment.status}
              </p>
              <h1 className="font-display text-2xl font-semibold text-white">
                Booking ID:{' '}
                <span className="font-mono-tabular text-teal-300">
                  {bookedAppointment.bookingId}
                </span>
              </h1>
            </div>
            <AlertCircle className="w-7 h-7 text-amber-300 shrink-0" aria-hidden="true" />
          </div>

          <p className="text-sm text-slate-300 mb-4">
            Your slot is saved as <strong>Pending Payment</strong>. A reminder has been logged
            so you can complete the {formatPkr(ADVANCE_AMOUNT_PKR)} advance payment anytime.
          </p>

          <dl className="grid grid-cols-2 gap-3 text-sm mb-5">
            <div>
              <dt className="text-slate-400 text-xs">Name</dt>
              <dd className="text-white font-medium break-words">{bookedAppointment.customerName}</dd>
            </div>
            <div>
              <dt className="text-slate-400 text-xs">Phone</dt>
              <dd className="font-mono-tabular text-white break-all">{bookedAppointment.phone}</dd>
            </div>
            <div>
              <dt className="text-slate-400 text-xs">Service</dt>
              <dd className="text-white font-medium">{bookedAppointment.serviceName}</dd>
            </div>
            <div>
              <dt className="text-slate-400 text-xs">When</dt>
              <dd className="text-white font-medium">
                {formatReadableDate(bookedAppointment.date)} · {bookedAppointment.time}
              </dd>
            </div>
          </dl>

          <div className="flex flex-col gap-2.5">
            {bookedAppointment.status === 'Pending Payment' && (
              <button
                type="button"
                onClick={() => onNavigate(`/pay/${bookedAppointment.bookingId}`)}
                className="min-h-[48px] w-full rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                <span>Pay Now ({formatPkr(ADVANCE_AMOUNT_PKR)})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => resetChat()}
              className="min-h-[46px] w-full rounded-xl border border-teal-500/40 text-teal-200 hover:bg-teal-500/10 text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Start New Chat</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="min-h-[44px] w-full rounded-xl border border-white/15 text-slate-200 hover:text-white text-sm font-medium cursor-pointer"
            >
              Back to Website
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 h-[100dvh] z-50 bg-[#080C10] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Chat with Noor"
    >
      {/* Top Header */}
      <header className="shrink-0 px-3 sm:px-6 h-16 border-b border-white/[0.08] bg-[#0B1016] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#14B8A6] to-[#D4AF37] text-[#061110] font-display font-bold text-lg flex items-center justify-center shrink-0">
            N
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-base font-semibold text-white truncate">
              Chat with Noor
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {selectedService ? selectedService.name : BUSINESS_INFO.aiHours}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => resetChat()}
            className="min-h-[44px] px-3 rounded-xl border border-white/15 text-slate-200 hover:border-teal-400 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            aria-label="Restart chat"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCloseChat()}
            className="w-11 h-11 rounded-xl border border-white/10 text-slate-300 hover:text-white hover:border-white/25 inline-flex items-center justify-center cursor-pointer"
            aria-label="Close chat"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Compact language toggle strip */}
      <div className="shrink-0 px-3 sm:px-6 py-2 border-b border-white/[0.06] bg-[#090E14]">
        <div
          className="max-w-3xl mx-auto grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0E141B] border border-white/[0.08]"
          role="group"
          aria-label="Chat language"
        >
          {(
            [
              { id: 'bilingual', label: 'EN + Urdu' },
              { id: 'english', label: 'English' },
              { id: 'roman_urdu', label: 'Roman Urdu' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLanguageMode(opt.id)}
              className={`min-h-[40px] px-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                languageMode === opt.id
                  ? 'bg-[#14B8A6] text-[#041311]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4 space-y-4">
        <div className="max-w-3xl mx-auto space-y-4">
          {transcript.map((msg) => {
            const isAi = msg.sender === 'ai';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isAi ? 'items-start' : 'items-end'} animate-fade-up`}
              >
                <div className="text-[11px] text-slate-400 mb-1 px-1">
                  <span className={isAi ? 'text-teal-300 font-medium' : 'text-[#D4AF37] font-medium'}>
                    {isAi ? 'Noor' : 'You'}
                  </span>
                  <span className="mx-1.5">·</span>
                  <span className="font-mono-tabular">{msg.timestamp}</span>
                </div>
                <div
                  className={`max-w-[90%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm sm:text-base leading-relaxed break-words ${
                    isAi
                      ? 'bg-[#121A23] border border-white/[0.08] text-slate-100 rounded-tl-sm'
                      : 'bg-[#14B8A6] text-[#041311] font-medium rounded-tr-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })}

          {/* Inline Booking Card */}
          {bookedAppointment && (
            <div className="rounded-2xl border border-teal-500/40 bg-[#0D1A1C] p-4 sm:p-5 animate-fade-up">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <p className="text-xs font-medium text-[#D4AF37] mb-0.5">
                    Status: {bookedAppointment.status}
                  </p>
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-white">
                    Booking ID:{' '}
                    <span className="font-mono-tabular text-teal-300">
                      {bookedAppointment.bookingId}
                    </span>
                  </h2>
                </div>
                <CheckCircle2 className="w-6 h-6 text-teal-400 shrink-0" aria-hidden="true" />
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs sm:text-sm mb-3">
                <div>
                  <dt className="text-slate-400 text-[11px]">Name</dt>
                  <dd className="text-white font-medium break-words">
                    {bookedAppointment.customerName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 text-[11px]">Phone</dt>
                  <dd className="font-mono-tabular text-white break-all">
                    {bookedAppointment.phone}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 text-[11px]">Service</dt>
                  <dd className="text-white font-medium">{bookedAppointment.serviceName}</dd>
                </div>
                <div>
                  <dt className="text-slate-400 text-[11px]">When</dt>
                  <dd className="text-white font-medium">
                    {formatReadableDate(bookedAppointment.date)} · {bookedAppointment.time}
                  </dd>
                </div>
              </dl>

              {sheetResult && (
                <div className="rounded-xl bg-[#080C10] border border-white/10 px-3 py-2 text-xs text-slate-300 flex items-center gap-2">
                  {sheetResult.status === 'synced' ? (
                    <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  )}
                  <span>{sheetResult.message}</span>
                </div>
              )}
            </div>
          )}

          <div ref={transcriptEndRef} />
        </div>
      </div>

      {/* Bottom Quick Buttons + Typing Input (pinned cleanly above mobile keyboard) */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#0B1016] px-3 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {quickButtons.length > 0 && (
            <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
              {quickButtons.map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  disabled={isSaving}
                  onClick={btn.action}
                  className={`min-h-[44px] px-3.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    btn.tone === 'primary'
                      ? 'bg-[#14B8A6] hover:bg-teal-400 text-[#041311]'
                      : btn.tone === 'gold'
                        ? 'bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05]'
                        : btn.tone === 'danger'
                          ? 'border border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                          : 'border border-teal-500/35 bg-[#101D20] hover:bg-teal-500/20 text-teal-100'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
            <input
              ref={inputRef}
              type={step === 'ask_phone' ? 'tel' : 'text'}
              value={textInput}
              disabled={isSaving}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                step === 'ask_name'
                  ? 'Type your name...'
                  : step === 'ask_phone'
                    ? 'Type your phone number (e.g. 03001234567)...'
                    : 'Type a message, service, or question...'
              }
              className="flex-1 min-w-0 min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!textInput.trim() || isSaving}
              className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] shrink-0 disabled:opacity-40 cursor-pointer"
              aria-label="Send message"
            >
              <Send className="w-5 h-5" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
