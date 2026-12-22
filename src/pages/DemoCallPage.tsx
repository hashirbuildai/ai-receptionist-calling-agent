import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarCheck,
  Check,
  CheckCircle2,
  CreditCard,
  Database,
  FileSpreadsheet,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BUSINESS_INFO, MEDIA_ASSETS } from '../config';
import { Waveform } from '../components/Waveform';
import { formatReadableDate, getOffsetDateISO } from '../data/seed';
import { ADVANCE_AMOUNT_PKR, formatPkr, getServiceTotalPkr } from '../lib/jazzcash';
import type { CrmStore } from '../store/crmStore';
import type {
  Appointment,
  CallLanguageMode,
  ServiceItem,
  SheetSyncResult,
  TranscriptMessage,
  WorkflowNodeKey,
} from '../types';

interface DemoCallPageProps {
  store: CrmStore;
  onNavigate: (path: string) => void;
}

type CallStatus = 'idle' | 'ringing' | 'active' | 'ended';
type ConversationStep =
  | 'idle'
  | 'ask_service'
  | 'ask_day'
  | 'offer_slots'
  | 'ask_name'
  | 'ask_phone'
  | 'confirm'
  | 'payment_choice'
  | 'cancelled'
  | 'pay_later_done';

type WorkflowState = 'pending' | 'active' | 'done' | 'warning';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

const WORKFLOW_NODES: Array<{
  key: WorkflowNodeKey;
  label: string;
  icon: typeof Phone;
}> = [
  { key: 'call_received', label: 'Call Received', icon: Phone },
  { key: 'ai_understanding', label: 'AI Understanding', icon: Sparkles },
  { key: 'slot_check', label: 'Slot Check', icon: CalendarCheck },
  { key: 'booking', label: 'Booking', icon: CheckCircle2 },
  { key: 'crm', label: 'CRM', icon: Database },
  { key: 'google_sheets', label: 'Google Sheets', icon: FileSpreadsheet },
  { key: 'reminder', label: 'Reminder', icon: Bell },
];

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function detectSpeechRecognition(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function matchService(text: string, services: ServiceItem[]): ServiceItem | null {
  const lower = text.toLowerCase();
  const active = services.filter((s) => s.active);

  for (const s of active) {
    if (lower.includes(s.name.toLowerCase())) return s;
  }

  const keywordMap: Array<{ terms: string[]; matchNames: string[] }> = [
    { terms: ['checkup', 'check up', 'doctor', 'health', 'dawa', 'clinic', 'screening'], matchNames: ['checkup'] },
    { terms: ['hydraglow', 'hydra', 'glow'], matchNames: ['hydraglow'] },
    { terms: ['facial', 'skin', 'chehra', 'cleanup', 'clean up', 'glowing'], matchNames: ['facial'] },
    { terms: ['beard', 'grooming', 'spa', 'trim', 'daari'], matchNames: ['grooming', 'spa', 'trim'] },
    { terms: ['haircut', 'hair cut', 'hair', 'bal', 'baar', 'styling', 'cutting'], matchNames: ['haircut'] },
    { terms: ['consult', 'consultation', 'advice', 'mashwara', 'talk', 'specialist'], matchNames: ['consultation'] },
  ];

  for (const entry of keywordMap) {
    if (entry.terms.some((term) => lower.includes(term))) {
      const found = active.find((s) =>
        entry.matchNames.some((m) => s.name.toLowerCase().includes(m))
      );
      if (found) return found;
    }
  }

  return null;
}

function matchDateISO(text: string): { iso: string; label: string } | null {
  const lower = text.toLowerCase();

  // Check "kal nahi parso" / day after tomorrow BEFORE "kal" / "tomorrow"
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
    const iso = getOffsetDateISO(0);
    return { iso, label: 'Today' };
  }
  if (lower.includes('tomorrow') || lower.includes('kal')) {
    const iso = getOffsetDateISO(1);
    return { iso, label: 'Tomorrow' };
  }
  if (lower.includes('weekend') || lower.includes('saturday')) {
    const d = new Date();
    const daysUntilSat = (6 - d.getDay() + 7) % 7 || 7;
    const iso = getOffsetDateISO(daysUntilSat);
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
    const iso = getOffsetDateISO(0);
    return { iso, label: 'Today' };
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
  mode: CallLanguageMode
): string | null {
  const lower = text.toLowerCase();
  const active = services.filter((s) => s.active);

  const isPrice = [
    'price',
    'fee',
    'fees',
    'kitna',
    'kitne',
    'cost',
    'charges',
    'rate',
    'paisa',
    'paise',
    'rupee',
    'how much',
  ].some((k) => lower.includes(k));

  const isTiming = [
    'timing',
    'timings',
    'kab khulta',
    'kab band',
    'hours',
    'open',
    'close',
    'opening',
    'closing',
    'waqt',
  ].some((k) => lower.includes(k));

  const isLocation = [
    'location',
    'kahan',
    'kidhar',
    'address',
    'where',
    'map',
    'jagah',
    'branch',
    'gulberg',
  ].some((k) => lower.includes(k));

  const isDiscount = [
    'discount',
    'kam karen',
    'kam kar',
    'offer',
    'deal',
    'sasta',
    'less',
    'concession',
  ].some((k) => lower.includes(k));

  const isPayment = [
    'jazzcash',
    'easypaisa',
    'advance',
    'deposit',
    'card',
    'bank',
    'how to pay',
    'payment',
    'online pay',
  ].some((k) => lower.includes(k));

  const isDetails = [
    'detail',
    'details',
    'kya hota',
    'what is included',
    'include',
    'kitni der',
    'duration',
    'minutes',
    'explain',
    'about',
  ].some((k) => lower.includes(k));

  const isGeneral = [
    'walk in',
    'walk-in',
    'parking',
    'female staff',
    'lady doctor',
    'home service',
    'whatsapp',
    'number',
  ].some((k) => lower.includes(k));

  if (isPrice) {
    const mentioned = matchService(text, active) || selectedService;
    if (mentioned) {
      const pkr = formatPkr(getServiceTotalPkr(mentioned.price));
      return mode === 'roman_urdu'
        ? `${mentioned.name} ki fee ${pkr} hai (${mentioned.durationMins} minutes). Sirf Rs ${ADVANCE_AMOUNT_PKR} advance deposit booking confirm karne ke liye hai.`
        : `${mentioned.name} is ${pkr} (${mentioned.durationMins} mins). You only pay ${formatPkr(ADVANCE_AMOUNT_PKR)} advance online to confirm your slot.`;
    }
    const list = active
      .slice(0, 4)
      .map((s) => `${s.name} ${formatPkr(getServiceTotalPkr(s.price))}`)
      .join(', ');
    return mode === 'roman_urdu'
      ? `Hamare rates: ${list}. Booking ke liye sirf Rs ${ADVANCE_AMOUNT_PKR} advance deposit hota hai.`
      : `Our rates are: ${list}. Only ${formatPkr(ADVANCE_AMOUNT_PKR)} advance is needed to confirm your booking.`;
  }

  if (isTiming) {
    return mode === 'roman_urdu'
      ? `Clinic aur salon rozana subah 9:00 AM se raat 9:00 PM tak khulta hai (${BUSINESS_INFO.hours}). AI reception 24/7 active hai.`
      : `We are open daily from ${BUSINESS_INFO.hours}. Our AI receptionist answers calls 24/7.`;
  }

  if (isLocation) {
    return mode === 'roman_urdu'
      ? `Hamara address hai: ${BUSINESS_INFO.address}. Parking available hai.`
      : `We are located at ${BUSINESS_INFO.address}. Easy parking is available right outside.`;
  }

  if (isDiscount) {
    return mode === 'roman_urdu'
      ? `Hamare prices pehle hi fixed aur affordable hain, lekin first consultation ke sath specialist bundle offer bata sakte hain.`
      : `Our standard rates are fixed, though our front desk can share seasonal package deals during your visit.`;
  }

  if (isPayment) {
    return mode === 'roman_urdu'
      ? `Booking confirm karne ke liye sirf Rs ${ADVANCE_AMOUNT_PKR} advance deposit lagta hai. Aap JazzCash, Easypaisa, Debit/Credit Card, ya Bank Transfer se pay kar sakte hain. Baqi payment clinic par visit ke waqt.`
      : `To confirm your booking, only ${formatPkr(ADVANCE_AMOUNT_PKR)} advance is required via JazzCash, Easypaisa, Debit/Credit Card, or Bank Transfer. The remaining balance is paid at the clinic.`;
  }

  if (isDetails) {
    const mentioned = matchService(text, active) || selectedService;
    if (mentioned) {
      return `${mentioned.name} (${mentioned.durationMins} mins · ${formatPkr(getServiceTotalPkr(mentioned.price))}): ${mentioned.description}`;
    }
    return `We offer Checkup, Signature Facial, Haircut & Styling, Private Consultation, HydraGlow Facial, and Grooming & Hair Spa (30–60 mins each).`;
  }

  if (isGeneral) {
    if (lower.includes('parking')) {
      return 'Yes, free client parking is available right outside our Gulberg III entrance.';
    }
    if (lower.includes('female') || lower.includes('lady')) {
      return 'Yes, qualified female doctors and stylists are available on request during booking.';
    }
    if (lower.includes('whatsapp') || lower.includes('number')) {
      return `Our clinic phone and WhatsApp number is ${BUSINESS_INFO.phoneDisplay}.`;
    }
    if (lower.includes('walk')) {
      return 'Walk-ins are welcome, though booked appointments get priority with zero wait time.';
    }
  }

  return null;
}

function getStepReminder(
  step: ConversationStep,
  selectedService: ServiceItem | null,
  selectedDateLabel: string,
  offeredSlots: string[],
  mode: CallLanguageMode
): string {
  switch (step) {
    case 'ask_service':
      return mode === 'roman_urdu'
        ? 'Chalein booking shuru karte hain—aap kaun si service lena chahenge?'
        : 'Shall we continue your booking? Which service would you like—checkup, facial, haircut, or consultation?';
    case 'ask_day':
      return `Now, which day works best for ${selectedService?.name ?? 'your visit'}—Today, Tomorrow, or another day?`;
    case 'offer_slots':
      return `For ${selectedDateLabel}, open times are ${offeredSlots
        .slice(0, 4)
        .join(', ')}. Which slot should I reserve?`;
    case 'ask_name':
      return 'Apka naam kya hai? / What is your name?';
    case 'ask_phone':
      return 'Apka phone ya WhatsApp number kya hai? / What is your phone number?';
    case 'confirm':
      return 'Should I save this booking as Pending Payment now? (Yes / Cancel)';
    default:
      return '';
  }
}

function getPrompts(mode: CallLanguageMode) {
  if (mode === 'english') {
    return {
      greeting: `Hello! This is Noor, your AI receptionist at ${BUSINESS_INFO.clinicExampleName}. You can ask about prices, timings, or location—or tell me which service you want to book today!`,
      retryService:
        'Please pick or say checkup, facial, haircut, or consultation. You can also ask about prices or timings.',
      askDay: (serviceName: string, pkr: string) =>
        `Great choice—${serviceName} (${pkr}). Which day would you like to come in? Today, tomorrow, or day after tomorrow?`,
      offerSlots: (serviceName: string, dayLabel: string, slots: string[]) =>
        `I checked our schedule for ${serviceName} on ${dayLabel}. Available slots are ${slots
          .slice(0, 4)
          .join(', ')}. Which time suits you best?`,
      retrySlot: (slots: string[]) =>
        `Please pick one of these open slots: ${slots.slice(0, 4).join(', ')}.`,
      askName: 'What is your name? / Apka naam kya hai?',
      retryName: 'Please tell or type your full name so I can write it on the booking.',
      askPhone: (name: string) =>
        `Thank you, ${name}. What is your phone or WhatsApp number? / Apka phone number kya hai?`,
      retryPhone: 'Please share a valid phone number (at least 7 digits).',
      confirmReadback: (name: string, serviceName: string, dayLabel: string, slot: string, phone: string) =>
        `Please confirm: ${serviceName} for ${name} on ${dayLabel} at ${slot}. Phone: ${phone}. Advance deposit Rs ${ADVANCE_AMOUNT_PKR} confirms your slot. Should I create this booking?`,
      pendingPaymentMsg: (bookingId: string, serviceName: string, dayLabel: string, slot: string) =>
        `Booking ${bookingId} is saved as Pending Payment for ${serviceName} on ${dayLabel} at ${slot}. Please tap Pay Now to pay Rs ${ADVANCE_AMOUNT_PKR} advance via JazzCash to confirm, or choose Pay Later.`,
      payLaterMsg: (bookingId: string) =>
        `No problem! Booking ${bookingId} stays as Pending Payment and we have added a follow-up reminder for our desk. You can pay Rs ${ADVANCE_AMOUNT_PKR} anytime to confirm.`,
      cancelledMsg: (bookingId: string) =>
        `Understood. Booking ${bookingId} has been cancelled and updated in our schedule.`,
      changeTimeMsg: (slots: string[], dayLabel: string) =>
        `Sure! For ${dayLabel}, open slots are ${slots.slice(0, 4).join(', ')}. Which time would you like?`,
    };
  }

  return {
    greeting: `Assalam-o-Alaikum! Main Noor hoon, AI Receptionist at ${BUSINESS_INFO.clinicExampleName}. Price, timing ya address pooch sakte hain—ya batayein kaun si service book karni hai?`,
    retryService:
      'Barah-e-karam checkup, facial, haircut, ya consultation select karein. Aap price ya timing bhi pooch sakte hain.',
    askDay: (serviceName: string, pkr: string) =>
      `Bohat acha! ${serviceName} (${pkr}). Aap kis din aana chahenge? Today (aaj), tomorrow (kal), ya parso?`,
    offerSlots: (serviceName: string, dayLabel: string, slots: string[]) =>
      `Maine ${dayLabel} ke liye ${serviceName} ka schedule check kiya hai. Khali slots hain: ${slots
        .slice(0, 4)
        .join(', ')}. Kaun sa time munasib rahega?`,
    retrySlot: (slots: string[]) =>
      `Please in open times mein se choose karein: ${slots.slice(0, 4).join(', ')}.`,
    askName: 'Apka naam kya hai? / What is your name?',
    retryName: 'Meharbani karke apna poora naam bol kar ya type kar ke batayein.',
    askPhone: (name: string) =>
      `Shukriya ${name}! Apka phone ya WhatsApp number kya hai? / What is your phone number?`,
    retryPhone: 'Barah-e-karam sahi phone number batayein (kam az kam 7 digits).',
    confirmReadback: (name: string, serviceName: string, dayLabel: string, slot: string, phone: string) =>
      `Confirm kar lein: ${name}, ${serviceName}, ${dayLabel} ko ${slot} baje. Number ${phone}. Slot confirm karne ke liye Rs ${ADVANCE_AMOUNT_PKR} advance deposit hai. Booking create kar dun?`,
    pendingPaymentMsg: (bookingId: string, serviceName: string, dayLabel: string, slot: string) =>
      `Booking ${bookingId} save ho gayi hai (Pending Payment) — ${serviceName}, ${dayLabel} ${slot}. Confirm karne ke liye Pay Now par tap karein (Rs ${ADVANCE_AMOUNT_PKR} JazzCash advance), ya Pay Later choose karein.`,
    payLaterMsg: (bookingId: string) =>
      `Koi masla nahi! Booking ${bookingId} Pending Payment par rahegi aur follow-up reminder save ho gaya hai. Aap baad mein Rs ${ADVANCE_AMOUNT_PKR} pay karke confirm kar sakte hain.`,
    cancelledMsg: (bookingId: string) =>
      `Theek hai, booking ${bookingId} cancel kar di gayi hai.`,
    changeTimeMsg: (slots: string[], dayLabel: string) =>
      `Koi masla nahi! ${dayLabel} ke khali slots hain: ${slots.slice(0, 4).join(', ')}. Kaun sa time rakhein?`,
  };
}

export function DemoCallPage({ store, onNavigate }: DemoCallPageProps) {
  const [languageMode, setLanguageMode] = useState<CallLanguageMode>('bilingual');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [micMuted, setMicMuted] = useState(false);
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [chatOpen, setChatOpen] = useState(true);
  const [step, setStep] = useState<ConversationStep>('idle');
  const [seconds, setSeconds] = useState(0);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micNotice, setMicNotice] = useState('');
  const [textInput, setTextInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [selectedDateISO, setSelectedDateISO] = useState<string>(getOffsetDateISO(0));
  const [selectedDateLabel, setSelectedDateLabel] = useState<string>('Today');
  const [offeredSlots, setOfferedSlots] = useState<string[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');

  const [bookedAppointment, setBookedAppointment] = useState<Appointment | null>(null);
  const [sheetResult, setSheetResult] = useState<SheetSyncResult | null>(null);
  const [followUpLogged, setFollowUpLogged] = useState(false);

  const [workflow, setWorkflow] = useState<Record<WorkflowNodeKey, WorkflowState>>({
    call_received: 'pending',
    ai_understanding: 'pending',
    slot_check: 'pending',
    booking: 'pending',
    crm: 'pending',
    google_sheets: 'pending',
    reminder: 'pending',
  });

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const speechSupported = useMemo(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    []
  );
  const micSupported = useMemo(() => detectSpeechRecognition() !== null, []);

  // Scroll transcript to latest message
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcript, chatOpen]);

  // Call duration timer
  useEffect(() => {
    if (callStatus !== 'active') return;
    const id = window.setInterval(() => setSeconds((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [callStatus]);

  // Prevent background scrolling while full-screen call overlay is open
  useEffect(() => {
    if (callStatus === 'ringing' || callStatus === 'active') {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
    return undefined;
  }, [callStatus]);

  // Stop speech/recognition on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, []);

  const speakText = useCallback(
    (text: string) => {
      if (!speakerOn || !speechSupported) {
        setIsAiSpeaking(false);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.98;
        utterance.pitch = 1.02;
        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find(
            (v) =>
              /en-(GB|US|IN|AU)/i.test(v.lang) &&
              /female|samantha|zira|google|aria/i.test(v.name)
          ) || voices.find((v) => /en/i.test(v.lang));
        if (preferred) utterance.voice = preferred;
        utterance.onstart = () => setIsAiSpeaking(true);
        utterance.onend = () => setIsAiSpeaking(false);
        utterance.onerror = () => setIsAiSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsAiSpeaking(false);
      }
    },
    [speakerOn, speechSupported]
  );

  const appendMessage = useCallback(
    (sender: TranscriptMessage['sender'], text: string) => {
      const msg: TranscriptMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender,
        text,
        timestamp: nowTimeLabel(),
      };
      setTranscript((prev) => [...prev, msg]);
      return msg;
    },
    []
  );

  const sayAsAi = useCallback(
    (text: string) => {
      appendMessage('ai', text);
      speakText(text);
    },
    [appendMessage, speakText]
  );

  const resetWorkflow = useCallback(() => {
    setWorkflow({
      call_received: 'pending',
      ai_understanding: 'pending',
      slot_check: 'pending',
      booking: 'pending',
      crm: 'pending',
      google_sheets: 'pending',
      reminder: 'pending',
    });
  }, []);

  const startCall = (openChatImmediately = true) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTranscript([]);
    setSeconds(0);
    setSelectedService(null);
    setSelectedDateISO(getOffsetDateISO(0));
    setSelectedDateLabel('Today');
    setOfferedSlots([]);
    setSelectedSlot('');
    setCustomerName('');
    setCustomerPhone('');
    setBookedAppointment(null);
    setSheetResult(null);
    setFollowUpLogged(false);
    setMicNotice('');
    setTextInput('');
    setMicMuted(false);
    setChatOpen(openChatImmediately);
    resetWorkflow();
    setCallStatus('ringing');
    setStep('idle');
    setWorkflow((prev) => ({ ...prev, call_received: 'active' }));

    window.setTimeout(() => {
      setCallStatus('active');
      setStep('ask_service');
      setWorkflow((prev) => ({
        ...prev,
        call_received: 'done',
        ai_understanding: 'active',
      }));
      const prompts = getPrompts(languageMode);
      sayAsAi(prompts.greeting);
    }, 650);
  };

  const endCall = async () => {
    recognitionRef.current?.stop();
    setIsListening(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsAiSpeaking(false);

    if (
      bookedAppointment &&
      bookedAppointment.status === 'Pending Payment' &&
      !followUpLogged &&
      step !== 'cancelled'
    ) {
      setFollowUpLogged(true);
      await store.markPendingPaymentFollowUp({
        bookingId: bookedAppointment.bookingId,
        note: `Caller ended call without paying Rs ${ADVANCE_AMOUNT_PKR}. Follow-up reminder queued.`,
        transcript,
        durationSeconds: seconds,
      });
      appendMessage(
        'system',
        `Call ended. Booking ${bookedAppointment.bookingId} kept as Pending Payment with a follow-up reminder.`
      );
    } else if (
      callStatus === 'active' &&
      !bookedAppointment &&
      step !== 'cancelled' &&
      transcript.length > 0
    ) {
      store.recordEndedCall({
        callerName: customerName || 'Demo Caller',
        callerPhone: customerPhone || 'Not provided',
        serviceRequested: selectedService?.name || 'Inquiry / Incomplete',
        durationSeconds: seconds,
        outcome: 'Ended Early',
        languageMode,
        sheetSyncStatus: 'local_only',
        transcript,
      });
      appendMessage('system', 'Call ended before booking confirmation.');
    }

    setCallStatus('ended');
  };

  const createPendingBooking = async (latestTranscript: TranscriptMessage[]) => {
    if (!selectedService || isSaving) return;
    setIsSaving(true);
    setWorkflow((prev) => ({
      ...prev,
      booking: 'active',
      crm: 'active',
    }));

    try {
      const { appointment, syncResult } = await store.createBookingFromCall({
        customerName,
        phone: customerPhone,
        service: selectedService,
        date: selectedDateISO,
        time: selectedSlot,
        languageMode,
        durationSeconds: Math.max(seconds, 10),
        transcript: latestTranscript,
        source: 'Live Call Demo',
        initialStatus: 'Pending Payment',
      });

      setBookedAppointment(appointment);
      setSheetResult(syncResult);
      setStep('payment_choice');

      setWorkflow((prev) => ({
        ...prev,
        call_received: 'done',
        ai_understanding: 'done',
        slot_check: 'done',
        booking: 'done',
        crm: 'done',
        google_sheets: syncResult.status === 'synced' ? 'done' : 'warning',
        reminder: 'active',
      }));

      const prompts = getPrompts(languageMode);
      sayAsAi(
        prompts.pendingPaymentMsg(
          appointment.bookingId,
          appointment.serviceName,
          selectedDateLabel,
          appointment.time
        )
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handlePayNowClick = async () => {
    if (!bookedAppointment) return;
    recognitionRef.current?.stop();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsAiSpeaking(false);
    setFollowUpLogged(true);
    await store.markPendingPaymentFollowUp({
      bookingId: bookedAppointment.bookingId,
      note: 'Caller opened JazzCash payment checkout.',
      transcript,
      durationSeconds: seconds,
    });
    setCallStatus('ended');
    onNavigate(`/pay/${bookedAppointment.bookingId}`);
  };

  const handlePayLaterClick = async () => {
    if (!bookedAppointment) return;
    setFollowUpLogged(true);
    const res = await store.markPendingPaymentFollowUp({
      bookingId: bookedAppointment.bookingId,
      note: `Caller chose Pay Later. Follow-up reminder scheduled for Rs ${ADVANCE_AMOUNT_PKR} advance.`,
      transcript,
      durationSeconds: seconds,
    });
    setSheetResult(res);
    setWorkflow((prev) => ({ ...prev, reminder: 'done' }));
    setStep('pay_later_done');
    const prompts = getPrompts(languageMode);
    sayAsAi(prompts.payLaterMsg(bookedAppointment.bookingId));
  };

  const handleCancelBookingClick = async () => {
    if (!bookedAppointment) {
      setStep('cancelled');
      sayAsAi('No problem—no booking was created. Call again anytime!');
      return;
    }
    setFollowUpLogged(true);
    const res = await store.cancelBookingByCustomer(
      bookedAppointment.bookingId,
      'Caller cancelled booking during live call.'
    );
    setBookedAppointment({ ...bookedAppointment, status: 'Cancelled' });
    setSheetResult(res);
    setStep('cancelled');
    const prompts = getPrompts(languageMode);
    sayAsAi(prompts.cancelledMsg(bookedAppointment.bookingId));
  };

  const handleUserReply = async (rawInput: string) => {
    const text = rawInput.trim();
    if (!text || callStatus !== 'active' || isSaving) return;

    setTextInput('');
    setMicNotice('');
    const userMsg = appendMessage('customer', text);
    const updatedTranscript = [...transcript, userMsg];
    const prompts = getPrompts(languageMode);
    const lower = text.toLowerCase();

    // Payment choice actions
    if (step === 'payment_choice') {
      if (lower.includes('pay now') || lower.includes('jazzcash') || lower.includes('pay')) {
        if (lower.includes('later') || lower.includes('baad')) {
          await handlePayLaterClick();
          return;
        }
        await handlePayNowClick();
        return;
      }
      if (lower.includes('cancel') || lower.includes('nahi')) {
        await handleCancelBookingClick();
        return;
      }
    }

    // Handle reschedule request mid-flow (e.g., "kal nahi parso", "day after tomorrow", "change day/time")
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
        sayAsAi(
          `Got it—moved to ${nextDate.label}. ` +
            prompts.offerSlots(selectedService.name, nextDate.label, slots)
        );
        return;
      }
      const fallbackSlots =
        offeredSlots.length > 0
          ? offeredSlots
          : store.getAvailableSlots(selectedService.id, selectedDateISO);
      setOfferedSlots(fallbackSlots);
      setStep('offer_slots');
      sayAsAi(prompts.changeTimeMsg(fallbackSlots, selectedDateLabel));
      return;
    }

    // Free Q&A intent check (does NOT break current step!)
    if (step !== 'ask_name' && step !== 'ask_phone') {
      const qaAnswer = detectFreeQaAnswer(text, store.services, selectedService, languageMode);
      // Only treat as pure Q&A if it doesn't also directly give a slot/confirmation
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
          'whatsapp',
          'walk in',
          'walk-in',
        ].some((k) => lower.includes(k));

      if (qaAnswer && (looksLikeQuestion || (step === 'ask_service' && !matchService(text, store.services)))) {
        const reminder = getStepReminder(
          step,
          selectedService,
          selectedDateLabel,
          offeredSlots,
          languageMode
        );
        sayAsAi(reminder ? `${qaAnswer} ${reminder}` : qaAnswer);
        return;
      }
    }

    if (step === 'ask_service') {
      const found = matchService(text, store.services);
      if (!found) {
        sayAsAi(prompts.retryService);
        return;
      }
      setSelectedService(found);
      setWorkflow((prev) => ({
        ...prev,
        ai_understanding: 'done',
        slot_check: 'active',
      }));
      setStep('ask_day');
      sayAsAi(prompts.askDay(found.name, formatPkr(getServiceTotalPkr(found.price))));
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
      setWorkflow((prev) => ({
        ...prev,
        slot_check: 'active',
      }));
      sayAsAi(prompts.offerSlots(selectedService?.name ?? 'your service', targetLabel, slots));
      return;
    }

    if (step === 'offer_slots') {
      const picked = matchSlot(text, offeredSlots);
      if (!picked) {
        sayAsAi(prompts.retrySlot(offeredSlots));
        return;
      }
      setSelectedSlot(picked);
      setWorkflow((prev) => ({
        ...prev,
        slot_check: 'done',
        booking: 'active',
      }));
      setStep('ask_name');
      sayAsAi(prompts.askName);
      return;
    }

    if (step === 'ask_name') {
      // Save caller's spoken/typed name directly as-is (strip simple intro phrase if present)
      const cleaned = text
        .replace(/^(my name is|i am|i'm|this is|mera naam|naam)\s+/i, '')
        .replace(/\s+(hai|he)$/i, '')
        .trim();
      if (cleaned.length < 2) {
        sayAsAi(prompts.retryName);
        return;
      }
      setCustomerName(cleaned);
      setStep('ask_phone');
      sayAsAi(prompts.askPhone(cleaned));
      return;
    }

    if (step === 'ask_phone') {
      // Use caller's spoken/typed number directly as-is
      const digits = text.replace(/\D/g, '');
      if (digits.length < 7) {
        sayAsAi(prompts.retryPhone);
        return;
      }
      setCustomerPhone(text);
      setStep('confirm');
      sayAsAi(
        prompts.confirmReadback(
          customerName,
          selectedService?.name ?? 'appointment',
          selectedDateLabel,
          selectedSlot,
          text
        )
      );
      return;
    }

    if (step === 'confirm') {
      if (lower.includes('cancel') || lower.includes('no') || lower.includes('nahi')) {
        setStep('cancelled');
        sayAsAi('No problem—booking cancelled. Call anytime if you need an appointment!');
        return;
      }
      if (lower.includes('change') || lower.includes('badal')) {
        setStep('offer_slots');
        sayAsAi(prompts.changeTimeMsg(offeredSlots, selectedDateLabel));
        return;
      }
      await createPendingBooking(updatedTranscript);
    }
  };

  const handleToggleMic = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    if (micMuted) {
      setMicMuted(false);
    }

    const SpeechRec = detectSpeechRecognition();
    if (!SpeechRec) {
      setMicNotice('Voice mic is unavailable in this browser. Please use the chat panel below.');
      setChatOpen(true);
      return;
    }

    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        setIsAiSpeaking(false);
      }

      const recognition = new SpeechRec();
      recognition.lang = languageMode === 'roman_urdu' ? 'en-PK' : 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.continuous = false;

      recognition.onstart = () => {
        setMicNotice('');
        setIsListening(true);
      };
      recognition.onend = () => setIsListening(false);
      recognition.onerror = (evt) => {
        setIsListening(false);
        if (evt.error === 'not-allowed') {
          setMicNotice('Microphone blocked. Type or tap buttons in the chat panel.');
        } else {
          setMicNotice('Could not hear clearly. Try again or type below.');
        }
        setChatOpen(true);
      };
      recognition.onresult = (evt) => {
        const spoken = evt.results?.[0]?.[0]?.transcript;
        if (spoken) {
          void handleUserReply(spoken);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setMicNotice('Could not start microphone. Please use the chat panel.');
      setChatOpen(true);
    }
  };

  const handleTextSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleUserReply(textInput);
  };

  const activeServices = store.services.filter((s) => s.active);

  // Quick-reply buttons ONLY for services, days, slots, Yes/No, Pay Now, Pay Later, Cancel (NEVER names or phones!)
  const quickReplies: Array<{
    label: string;
    action: () => void;
    tone?: 'primary' | 'gold' | 'danger' | 'default';
  }> = useMemo(() => {
    if (callStatus !== 'active') return [];
    switch (step) {
      case 'ask_service':
        return activeServices.slice(0, 4).map((s) => ({
          label: s.name,
          action: () => void handleUserReply(s.name),
          tone: 'default',
        }));
      case 'ask_day':
        return ['Today', 'Tomorrow', 'Day after tomorrow', 'This Saturday'].map((day) => ({
          label: day,
          action: () => void handleUserReply(day),
          tone: 'default',
        }));
      case 'offer_slots':
        return offeredSlots.slice(0, 4).map((slot) => ({
          label: slot,
          action: () => void handleUserReply(slot),
          tone: 'default',
        }));
      case 'confirm':
        return [
          { label: 'Yes, Confirm Booking', action: () => void handleUserReply('Yes'), tone: 'primary' },
          { label: 'Change Time', action: () => void handleUserReply('Change time'), tone: 'default' },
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
            label: 'Pay Later',
            action: () => void handlePayLaterClick(),
            tone: 'default',
          },
          {
            label: 'Cancel Booking',
            action: () => void handleCancelBookingClick(),
            tone: 'danger',
          },
        ];
      default:
        return [];
    }
  }, [activeServices, callStatus, offeredSlots, step, bookedAppointment]);

  const waveformState = isListening
    ? 'listening'
    : isAiSpeaking
      ? 'speaking'
      : callStatus === 'ringing'
        ? 'ringing'
        : 'idle';

  const inputPlaceholder =
    step === 'ask_name'
      ? 'Type your name (e.g. Ali Hassan)...'
      : step === 'ask_phone'
        ? 'Type your phone number (e.g. 0300 1234567)...'
        : 'Type message, service, or question (price, timing, address)...';

  const inCallOverlay = callStatus === 'ringing' || callStatus === 'active';

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      {/* Pre-Call / Post-Call Landing Card */}
      <div className="text-center max-w-2xl mx-auto mb-10">
        <p className="text-sm font-medium text-[#D4AF37] mb-2">Interactive Voice &amp; Chat Demo</p>
        <h1 className="font-display text-balance text-3xl sm:text-5xl font-semibold text-white mb-3">
          Call Noor — AI Receptionist
        </h1>
        <p className="text-base text-slate-300">
          Experience a real full-screen phone call with English &amp; Roman Urdu speech,
          live Q&amp;A (prices, timings, location, rescheduling), direct booking, and
          JazzCash advance checkout.
        </p>
      </div>

      {/* Language selector */}
      <div className="flex flex-wrap items-center justify-center gap-3 mb-8">
        <div
          className="inline-flex items-center p-1 rounded-xl bg-[#0E141B] border border-white/[0.08]"
          role="group"
          aria-label="Language mode"
        >
          {(
            [
              { id: 'bilingual', label: 'EN + Roman Urdu' },
              { id: 'english', label: 'English Only' },
              { id: 'roman_urdu', label: 'Roman Urdu' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLanguageMode(opt.id)}
              className={`min-h-[44px] px-3.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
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

      {/* Main Launcher Card */}
      <div className="max-w-xl mx-auto rounded-3xl border border-white/[0.08] bg-[#0E141B] p-8 sm:p-10 text-center">
        <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-teal-400/50 mx-auto mb-5 bg-[#131B24]">
          <img
            src={MEDIA_ASSETS.heroReception}
            alt="Noor — AI Receptionist"
            className="w-full h-full object-cover"
          />
        </div>
        <h2 className="font-display text-2xl font-semibold text-white">
          Noor — AI Receptionist
        </h2>
        <p className="text-sm text-slate-400 mt-1 mb-6">
          {BUSINESS_INFO.clinicExampleName} · Answers 24/7
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => startCall(true)}
            className="inline-flex items-center justify-center gap-2.5 min-h-[56px] w-full sm:w-auto px-8 rounded-full bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold text-base transition-transform active:scale-95 cursor-pointer"
          >
            <Phone className="w-5 h-5" aria-hidden="true" />
            <span>{callStatus === 'ended' ? 'Call Noor Again' : 'Start Live Call'}</span>
          </button>

          <button
            type="button"
            onClick={() => startCall(true)}
            className="inline-flex items-center justify-center gap-2 min-h-[56px] w-full sm:w-auto px-6 rounded-full border border-white/15 hover:border-teal-400/60 text-white font-medium text-base transition-colors cursor-pointer"
          >
            <MessageSquare className="w-5 h-5 text-teal-300" aria-hidden="true" />
            <span>Chat Booking</span>
          </button>
        </div>

        <p className="text-xs text-slate-400 mt-5">
          Ask freely: “Facial ki fee kitni hai?”, “Timings kya hain?”, “Address?”, or
          “Kal nahi parso book kar dein”.
        </p>
      </div>

      {/* Post-Call Booking Summary Card */}
      {callStatus === 'ended' && bookedAppointment && (
        <div className="max-w-xl mx-auto mt-6 rounded-2xl border border-teal-500/40 bg-[#0D1A1C] p-6 animate-fade-up">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <p className="text-xs font-medium text-[#D4AF37] mb-1">
                Status: {bookedAppointment.status}
              </p>
              <h3 className="font-display text-2xl font-semibold text-white">
                Booking ID:{' '}
                <span className="font-mono-tabular text-teal-300">
                  {bookedAppointment.bookingId}
                </span>
              </h3>
            </div>
            <CheckCircle2 className="w-7 h-7 text-teal-400 shrink-0" aria-hidden="true" />
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm mb-5">
            <div>
              <dt className="text-slate-400 text-xs">Name</dt>
              <dd className="text-white font-medium">{bookedAppointment.customerName}</dd>
            </div>
            <div>
              <dt className="text-slate-400 text-xs">Phone</dt>
              <dd className="font-mono-tabular text-white">{bookedAppointment.phone}</dd>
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

          {sheetResult && (
            <div className="rounded-xl border border-white/10 bg-[#080C10] px-4 py-3 text-xs text-slate-200 mb-4 flex items-center gap-2">
              {sheetResult.status === 'synced' ? (
                <CheckCircle2 className="w-4 h-4 text-teal-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-300 shrink-0" />
              )}
              <span>{sheetResult.message}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            {bookedAppointment.status === 'Pending Payment' && (
              <button
                type="button"
                onClick={() => onNavigate(`/pay/${bookedAppointment.bookingId}`)}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] flex-1 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] font-semibold text-sm cursor-pointer"
              >
                <CreditCard className="w-4 h-4" aria-hidden="true" />
                <span>Pay Now ({formatPkr(ADVANCE_AMOUNT_PKR)} Advance)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => startCall(true)}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-xl border border-white/15 text-sm font-medium text-white hover:border-white/35 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>New Call</span>
            </button>
          </div>
        </div>
      )}

      {/* Workflow Overview beneath launcher */}
      <div className="max-w-3xl mx-auto mt-10 rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6">
        <h3 className="font-display text-base font-semibold text-white mb-4">
          Live Booking Workflow
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {WORKFLOW_NODES.map((node, index) => {
            const state = workflow[node.key];
            const Icon = node.icon;
            return (
              <div
                key={node.key}
                className={`rounded-xl border px-3 py-2.5 text-xs flex items-center gap-2 ${
                  state === 'done'
                    ? 'border-teal-500/40 bg-teal-500/10 text-teal-200'
                    : state === 'active'
                      ? 'border-[#D4AF37] bg-[#1E1A10] text-amber-200'
                      : state === 'warning'
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                        : 'border-white/[0.06] bg-[#0A0F14] text-slate-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {index + 1}. {node.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* FULL-SCREEN PHONE CALL INTERFACE */}
      {inCallOverlay && (
        <div
          className="fixed inset-0 z-50 bg-[#060A0E] flex flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Live phone call with Noor AI Receptionist"
        >
          {/* Top Status Bar */}
          <div className="shrink-0 px-4 sm:px-6 h-16 border-b border-white/[0.08] bg-[#080D12] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-display text-base sm:text-lg font-semibold text-white truncate">
                Noor — AI Receptionist
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span className="font-mono-tabular text-[#D4AF37]">
                  {callStatus === 'ringing' ? 'Ringing...' : formatTimer(seconds)}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {languageMode === 'english'
                    ? 'English'
                    : languageMode === 'roman_urdu'
                      ? 'Roman Urdu'
                      : 'EN + Roman Urdu'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setChatOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-[#0F161E] text-sm font-medium text-teal-300 lg:hidden cursor-pointer shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
              <span>{chatOpen ? 'Hide Chat' : 'Chat'}</span>
            </button>
          </div>

          {/* Main Split Call Body */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Call Visual Stage (Avatar + Waveform + Active Workflow) */}
            <div
              className={`${
                chatOpen ? 'hidden lg:flex lg:w-[44%]' : 'flex-1 flex'
              } flex-col items-center justify-center p-6 text-center relative bg-gradient-to-b from-[#081216] via-[#060A0E] to-[#080C10] overflow-y-auto`}
            >
              <div className="relative mb-6">
                <div
                  className={`w-32 h-32 sm:w-40 sm:h-40 rounded-full overflow-hidden border-2 transition-colors ${
                    isListening
                      ? 'border-[#D4AF37]'
                      : isAiSpeaking
                        ? 'border-[#14B8A6]'
                        : 'border-white/20'
                  }`}
                >
                  <img
                    src={MEDIA_ASSETS.heroReception}
                    alt="Noor avatar"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                Noor — AI Receptionist
              </h2>
              <p className="font-mono-tabular text-xl text-[#D4AF37] mt-1">
                {callStatus === 'ringing' ? 'Calling front desk...' : formatTimer(seconds)}
              </p>

              <div className="my-6 w-full max-w-xs">
                <Waveform state={waveformState} />
                <p className="text-sm text-slate-300 mt-2 min-h-[20px]">
                  {isListening
                    ? 'Listening to your voice...'
                    : isAiSpeaking
                      ? 'Noor is speaking...'
                      : micMuted
                        ? 'Microphone muted'
                        : callStatus === 'ringing'
                          ? 'Connecting call...'
                          : 'Tap Speak or use the Chat panel'}
                </p>
              </div>

              {/* Live workflow pills inside desktop call stage */}
              <div className="w-full max-w-sm mt-2 grid grid-cols-2 gap-1.5 text-left">
                {WORKFLOW_NODES.map((node, i) => {
                  const state = workflow[node.key];
                  return (
                    <div
                      key={node.key}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-1 ${
                        state === 'done'
                          ? 'border-teal-500/40 bg-teal-500/10 text-teal-200'
                          : state === 'active'
                            ? 'border-[#D4AF37]/60 bg-[#D4AF37]/10 text-amber-200'
                            : state === 'warning'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                              : 'border-white/[0.06] bg-white/[0.02] text-slate-500'
                      }`}
                    >
                      <span className="truncate">
                        {i + 1}. {node.label}
                      </span>
                      {state === 'done' && <Check className="w-3 h-3 shrink-0" />}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Slide-In Chat & Quick Reply Panel */}
            {chatOpen && (
              <div className="flex-1 min-h-0 flex flex-col border-l border-white/[0.08] bg-[#0B1016]">
                <div className="shrink-0 px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Call Chat &amp; Transcript
                    </h3>
                    <p className="text-xs text-slate-400">
                      {!micSupported
                        ? 'Voice mic unavailable — type or tap buttons here'
                        : 'Speak freely or type replies directly'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setChatOpen(false)}
                    className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer"
                    aria-label="Hide chat panel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Message Bubbles */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                  {transcript.map((msg) => {
                    if (msg.sender === 'system') {
                      return (
                        <div key={msg.id} className="text-center text-xs text-slate-400 py-1">
                          {msg.text}
                        </div>
                      );
                    }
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
                          className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm sm:text-base leading-relaxed ${
                            isAi
                              ? 'bg-[#141D26] border border-white/[0.08] text-slate-100 rounded-tl-sm'
                              : 'bg-[#14B8A6] text-[#041311] font-medium rounded-tr-sm'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={transcriptEndRef} />
                </div>

                {/* Inline Notice */}
                {micNotice && (
                  <div className="px-4 py-2 text-xs text-amber-200 bg-amber-500/10 border-t border-amber-500/20">
                    {micNotice}
                  </div>
                )}

                {/* Quick Reply Buttons (services, days, slots, Yes/No, Pay Now, Pay Later, Cancel) */}
                <div className="shrink-0 p-3 sm:p-4 border-t border-white/[0.08] bg-[#080C10] space-y-2.5">
                  {quickReplies.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {quickReplies.map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          disabled={isSaving}
                          onClick={btn.action}
                          className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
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

                  {/* Always-visible 16px typing input */}
                  <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={textInput}
                      disabled={callStatus !== 'active' || isSaving}
                      onChange={(e) => setTextInput(e.target.value)}
                      placeholder={inputPlaceholder}
                      className="flex-1 min-w-0 min-h-[48px] px-4 rounded-xl bg-[#0E141B] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={callStatus !== 'active' || !textInput.trim() || isSaving}
                      className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] shrink-0 disabled:opacity-40 cursor-pointer"
                      aria-label="Send message"
                    >
                      <Send className="w-5 h-5" />
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Real-Call Control Bar (Mute, Speaker, Chat, End Call) */}
          <div className="shrink-0 px-3 sm:px-6 py-3 sm:py-4 border-t border-white/[0.08] bg-[#080D12]">
            <div className="max-w-md mx-auto grid grid-cols-4 gap-2 sm:gap-4 items-center">
              <button
                type="button"
                onClick={handleToggleMic}
                className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 border text-[11px] font-medium transition-colors cursor-pointer ${
                  isListening
                    ? 'bg-[#D4AF37] border-[#D4AF37] text-[#110E05]'
                    : micMuted
                      ? 'bg-white/10 border-white/20 text-slate-300'
                      : 'bg-[#121A22] border-white/10 text-white hover:border-teal-400'
                }`}
                aria-label={isListening ? 'Stop listening' : 'Speak'}
              >
                {micMuted && !isListening ? (
                  <MicOff className="w-5 h-5" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
                <span>{isListening ? 'Listening' : 'Speak'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !speakerOn;
                  setSpeakerOn(next);
                  if (!next && speechSupported) {
                    window.speechSynthesis.cancel();
                    setIsAiSpeaking(false);
                  }
                }}
                className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 border text-[11px] font-medium transition-colors cursor-pointer ${
                  speakerOn
                    ? 'bg-[#121A22] border-teal-500/40 text-teal-300'
                    : 'bg-white/5 border-white/10 text-slate-400'
                }`}
                aria-label={speakerOn ? 'Mute speaker' : 'Unmute speaker'}
              >
                {speakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                <span>{speakerOn ? 'Speaker' : 'Muted'}</span>
              </button>

              <button
                type="button"
                onClick={() => setChatOpen((prev) => !prev)}
                className={`min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 border text-[11px] font-medium transition-colors cursor-pointer ${
                  chatOpen
                    ? 'bg-teal-500/15 border-teal-400/50 text-teal-200'
                    : 'bg-[#121A22] border-white/10 text-white hover:border-teal-400'
                }`}
                aria-label="Toggle chat panel"
              >
                <MessageSquare className="w-5 h-5" />
                <span>Chat</span>
              </button>

              <button
                type="button"
                onClick={() => void endCall()}
                className="min-h-[52px] rounded-2xl flex flex-col items-center justify-center gap-1 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                aria-label="End call"
              >
                <PhoneOff className="w-5 h-5" />
                <span>End</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
