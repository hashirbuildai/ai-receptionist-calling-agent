import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarCheck,
  Check,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BUSINESS_INFO } from '../config';
import { Waveform } from '../components/Waveform';
import { formatCurrency, formatReadableDate, getOffsetDateISO } from '../data/seed';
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
  | 'completed';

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

  // Direct substring match
  for (const s of active) {
    if (lower.includes(s.name.toLowerCase())) return s;
  }

  // Helpful English + Roman Urdu keyword matching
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
  if (lower.includes('today') || lower.includes('aaj')) {
    const iso = getOffsetDateISO(0);
    return { iso, label: 'Today' };
  }
  if (lower.includes('tomorrow') || lower.includes('kal')) {
    const iso = getOffsetDateISO(1);
    return { iso, label: 'Tomorrow' };
  }
  if (
    lower.includes('day after') ||
    lower.includes('parson') ||
    lower.includes('parso') ||
    lower.includes('2 days')
  ) {
    const iso = getOffsetDateISO(2);
    return { iso, label: formatReadableDate(iso) };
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
  if (lower.includes('evening') || lower.includes('shaam') || lower.includes('morning') || lower.includes('subah')) {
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
    // Match bare hour e.g. "5", "2:30", "11"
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

function getPrompts(mode: CallLanguageMode) {
  if (mode === 'english') {
    return {
      greeting: `Hello! Welcome to ${BUSINESS_INFO.clinicExampleName}. I'm your AI receptionist. Which service would you like to book today—checkup, facial, haircut, or consultation?`,
      retryService:
        'Sorry, I didn’t catch the service. Please pick or say checkup, facial, haircut, or consultation.',
      askDay: (serviceName: string, price: number) =>
        `Great choice—${serviceName} (${formatCurrency(price)}). Which day would you like to come in? Today, tomorrow, or another day?`,
      offerSlots: (serviceName: string, dayLabel: string, slots: string[]) =>
        `I checked our schedule for ${serviceName} on ${dayLabel}. Open times are ${slots
          .slice(0, 4)
          .join(', ')}. Which time works best for you?`,
      retrySlot: (slots: string[]) =>
        `Please choose one of our open slots: ${slots.slice(0, 4).join(', ')}.`,
      askName: (slot: string, dayLabel: string) =>
        `${slot} on ${dayLabel} is open! May I have your full name for the booking?`,
      retryName: 'Could you please share your name so I can reserve the appointment?',
      askPhone: (name: string) =>
        `Thank you, ${name}. What is the best phone or WhatsApp number to reach you?`,
      retryPhone: 'Please share a valid phone number (at least 7 digits), like 0300 1234567.',
      confirmReadback: (name: string, serviceName: string, dayLabel: string, slot: string, phone: string) =>
        `Let me confirm: ${serviceName} for ${name} on ${dayLabel} at ${slot}. Contact number ${phone}. Should I confirm this booking now?`,
      bookedMsg: (bookingId: string, serviceName: string, dayLabel: string, slot: string) =>
        `Confirmed! Your Booking ID is ${bookingId} for ${serviceName} on ${dayLabel} at ${slot}. We have saved your appointment and queued your reminder. Have a wonderful day!`,
      changeTimeMsg: (slots: string[]) =>
        `No problem! Let's pick another time. Available slots are ${slots
          .slice(0, 4)
          .join(', ')}.`,
    };
  }

  if (mode === 'roman_urdu') {
    return {
      greeting: `Assalam-o-Alaikum! ${BUSINESS_INFO.clinicExampleName} mein khush amdeed. Aaj aap kaun si service book karna chahte hain—checkup, facial, haircut, ya consultation?`,
      retryService:
        'Maaf kijiye, service samajh nahi aayi. Barah-e-karam checkup, facial, haircut, ya consultation select karein.',
      askDay: (serviceName: string, price: number) =>
        `Bohat acha! ${serviceName} (${formatCurrency(price)}). Aap kis din aana chahenge? Aaj, kal, ya koi aur din?`,
      offerSlots: (serviceName: string, dayLabel: string, slots: string[]) =>
        `Maine ${dayLabel} ke liye ${serviceName} ka schedule check kiya hai. Khali slots hain: ${slots
          .slice(0, 4)
          .join(', ')}. Kaun sa time munasib rahega?`,
      retrySlot: (slots: string[]) =>
        `Barah-e-karam in khali times mein se ek choose karein: ${slots.slice(0, 4).join(', ')}.`,
      askName: (slot: string, dayLabel: string) =>
        `${dayLabel} ${slot} available hai! Booking ke liye aap ka poora naam kya hai?`,
      retryName: 'Meharbani karke apna naam bata dein taake booking save kar sakun.',
      askPhone: (name: string) =>
        `Shukriya ${name}. Aap ka phone ya WhatsApp number kya hai?`,
      retryPhone: 'Barah-e-karam sahi phone number likhein (kam az kam 7 digits), jaise 0300 1234567.',
      confirmReadback: (name: string, serviceName: string, dayLabel: string, slot: string, phone: string) =>
        `Main confirm kar deti hoon: ${name}, ${serviceName}, ${dayLabel} ko ${slot} baje. Number ${phone}. Kya booking confirm kar dun?`,
      bookedMsg: (bookingId: string, serviceName: string, dayLabel: string, slot: string) =>
        `Mubarak ho! Aap ki booking confirm ho gayi hai. Booking ID hai ${bookingId}, ${serviceName}, ${dayLabel} ${slot}. Reminder set kar diya gaya hai. Shukriya!`,
      changeTimeMsg: (slots: string[]) =>
        `Koi masla nahi! Doosra time choose karein: ${slots.slice(0, 4).join(', ')}.`,
    };
  }

  // Bilingual (English + Roman Urdu default)
  return {
    greeting: `Assalam-o-Alaikum! Welcome to ${BUSINESS_INFO.clinicExampleName}. I'm your AI receptionist. Which service would you like to book—checkup, facial, haircut, or consultation?`,
    retryService:
      'Sorry, samajh nahi aaya. Please pick or say checkup, facial, haircut, or consultation.',
    askDay: (serviceName: string, price: number) =>
      `Great choice—${serviceName} (${formatCurrency(price)}). Aap kis din aana chahenge? Today, tomorrow, or another day?`,
    offerSlots: (serviceName: string, dayLabel: string, slots: string[]) =>
      `I checked our schedule for ${serviceName} on ${dayLabel}. Available slots hain: ${slots
        .slice(0, 4)
        .join(', ')}. Which time works best for you?`,
    retrySlot: (slots: string[]) =>
      `Please choose one of these open slots: ${slots.slice(0, 4).join(', ')}.`,
    askName: (slot: string, dayLabel: string) =>
      `Perfect—${slot} on ${dayLabel} is open! Booking ke liye aap ka full name kya hai?`,
    retryName: 'Please tell me your full name so I can reserve this slot.',
    askPhone: (name: string) =>
      `Shukriya, ${name}! What is your best phone or WhatsApp number?`,
    retryPhone: 'Please share a valid phone number (at least 7 digits), e.g. 0300 1234567.',
    confirmReadback: (name: string, serviceName: string, dayLabel: string, slot: string, phone: string) =>
      `Let me double-check: ${serviceName} for ${name} on ${dayLabel} at ${slot}. Phone ${phone}. Confirm kar dun?`,
    bookedMsg: (bookingId: string, serviceName: string, dayLabel: string, slot: string) =>
      `Confirmed! Aap ki booking save ho gayi hai. Booking ID: ${bookingId} for ${serviceName} on ${dayLabel} at ${slot}. Reminder queued—see you soon!`,
    changeTimeMsg: (slots: string[]) =>
      `No problem! Available slots are ${slots.slice(0, 4).join(', ')}. Kaun sa time rakhein?`,
  };
}

export function DemoCallPage({ store }: DemoCallPageProps) {
  const [languageMode, setLanguageMode] = useState<CallLanguageMode>('bilingual');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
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

  // Auto scroll transcript
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcript]);

  // Call duration timer
  useEffect(() => {
    if (callStatus !== 'active') return;
    const id = window.setInterval(() => setSeconds((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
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
      if (!voiceEnabled || !speechSupported) {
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
          voices.find((v) => /en-(GB|US|IN|AU)/i.test(v.lang) && /female|samantha|zira|google|aria/i.test(v.name)) ||
          voices.find((v) => /en/i.test(v.lang));
        if (preferred) utterance.voice = preferred;
        utterance.onstart = () => setIsAiSpeaking(true);
        utterance.onend = () => setIsAiSpeaking(false);
        utterance.onerror = () => setIsAiSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsAiSpeaking(false);
      }
    },
    [speechSupported, voiceEnabled]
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

  const startCall = () => {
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
    setMicNotice('');
    setTextInput('');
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

  const endCall = () => {
    recognitionRef.current?.stop();
    setIsListening(false);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsAiSpeaking(false);

    if (callStatus === 'active' && step !== 'completed' && transcript.length > 0) {
      store.recordEndedCall({
        callerName: customerName || 'Demo Caller',
        callerPhone: customerPhone || 'Not provided',
        serviceRequested: selectedService?.name || 'Incomplete',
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

  const finalizeBooking = async (latestTranscript: TranscriptMessage[]) => {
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
        durationSeconds: Math.max(seconds, 12),
        transcript: latestTranscript,
        source: 'Live Call Demo',
      });

      setBookedAppointment(appointment);
      setSheetResult(syncResult);
      setStep('completed');

      setWorkflow((prev) => ({
        ...prev,
        call_received: 'done',
        ai_understanding: 'done',
        slot_check: 'done',
        booking: 'done',
        crm: 'done',
        google_sheets: syncResult.status === 'synced' ? 'done' : 'warning',
        reminder: 'done',
      }));

      const prompts = getPrompts(languageMode);
      sayAsAi(
        prompts.bookedMsg(
          appointment.bookingId,
          appointment.serviceName,
          selectedDateLabel,
          appointment.time
        )
      );
      setCallStatus('ended');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUserReply = async (rawInput: string) => {
    const text = rawInput.trim();
    if (!text || callStatus !== 'active' || isSaving) return;

    setTextInput('');
    setMicNotice('');
    const userMsg = appendMessage('customer', text);
    const updatedTranscript = [...transcript, userMsg];
    const prompts = getPrompts(languageMode);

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
      sayAsAi(prompts.askDay(found.name, found.price));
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
      sayAsAi(prompts.askName(picked, selectedDateLabel));
      return;
    }

    if (step === 'ask_name') {
      const cleaned = text.replace(/^(my name is|i am|this is|mera naam|naam)\s+/i, '').trim();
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
      const lower = text.toLowerCase();
      if (
        lower.includes('change') ||
        lower.includes('no') ||
        lower.includes('nahi') ||
        lower.includes('different') ||
        lower.includes('badal')
      ) {
        setStep('offer_slots');
        sayAsAi(prompts.changeTimeMsg(offeredSlots));
        return;
      }
      await finalizeBooking(updatedTranscript);
    }
  };

  const handleToggleMic = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRec = detectSpeechRecognition();
    if (!SpeechRec) {
      setMicNotice(
        'Voice microphone is not supported in this browser. Please tap a quick reply or type below.'
      );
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
          setMicNotice('Microphone permission was blocked. Tap a quick reply or type below.');
        } else {
          setMicNotice('Could not hear clearly. Try again or tap a quick reply.');
        }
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
      setMicNotice('Could not start microphone. Please tap a quick reply or type below.');
    }
  };

  const handleTextSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleUserReply(textInput);
  };

  const activeServices = store.services.filter((s) => s.active);

  const quickReplies: string[] = useMemo(() => {
    if (callStatus !== 'active') return [];
    switch (step) {
      case 'ask_service':
        return activeServices.slice(0, 4).map((s) => s.name);
      case 'ask_day':
        return ['Today', 'Tomorrow', 'Day after tomorrow', 'This Saturday'];
      case 'offer_slots':
        return offeredSlots.slice(0, 4);
      case 'ask_name':
        return ['Ayesha Khan', 'Usman Ali', 'Sara Ahmed'];
      case 'ask_phone':
        return ['0300 4821900', '0321 5542093'];
      case 'confirm':
        return ['Yes, confirm booking', 'Change time'];
      default:
        return [];
    }
  }, [activeServices, callStatus, offeredSlots, step]);

  const waveformState = isListening
    ? 'listening'
    : isAiSpeaking
      ? 'speaking'
      : callStatus === 'ringing'
        ? 'ringing'
        : 'idle';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <p className="text-sm font-medium text-[#D4AF37] mb-1">Interactive Phone Demo</p>
          <h1 className="font-display text-balance text-3xl sm:text-4xl font-semibold text-white">
            Live AI Receptionist Call
          </h1>
          <p className="text-sm sm:text-base text-slate-300 mt-1 max-w-xl">
            Press Call to talk, tap quick replies, or type. Finishing a call creates a
            real booking with a Booking ID in your CRM.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center p-1 rounded-xl bg-[#0E141B] border border-white/[0.08]"
            role="group"
            aria-label="Call language mode"
          >
            {(
              [
                { id: 'bilingual', label: 'EN + Roman Urdu' },
                { id: 'english', label: 'English' },
                { id: 'roman_urdu', label: 'Roman Urdu' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={callStatus === 'active' || callStatus === 'ringing'}
                onClick={() => setLanguageMode(opt.id)}
                className={`min-h-[40px] px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer ${
                  languageMode === opt.id
                    ? 'bg-[#14B8A6] text-[#041311]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !voiceEnabled;
              setVoiceEnabled(next);
              if (!next && speechSupported) {
                window.speechSynthesis.cancel();
                setIsAiSpeaking(false);
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[48px] px-3.5 rounded-xl border border-white/10 bg-[#0E141B] text-sm text-slate-200 hover:border-white/25 transition-colors cursor-pointer"
            aria-label={voiceEnabled ? 'Mute AI voice' : 'Unmute AI voice'}
          >
            {voiceEnabled ? (
              <>
                <Volume2 className="w-4 h-4 text-teal-400" aria-hidden="true" />
                <span className="hidden sm:inline">Voice On</span>
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span className="hidden sm:inline">Muted</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Phone Interface */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-6 sm:p-8 text-center">
            <p className="text-xs font-medium text-slate-400 mb-1">
              {BUSINESS_INFO.clinicExampleName}
            </p>
            <h2 className="font-display text-2xl font-semibold text-white">
              AI Receptionist Line
            </h2>

            <div className="mt-2 font-mono-tabular text-lg text-[#D4AF37]">
              {callStatus === 'idle'
                ? 'Ready to call'
                : callStatus === 'ringing'
                  ? 'Connecting...'
                  : callStatus === 'active'
                    ? formatTimer(seconds)
                    : `Call ended · ${formatTimer(seconds)}`}
            </div>

            <div className="my-5">
              <Waveform state={waveformState} />
              <p className="text-xs text-slate-400 mt-1 min-h-[18px]">
                {isListening
                  ? 'Listening to your voice...'
                  : isAiSpeaking
                    ? 'AI receptionist is speaking...'
                    : callStatus === 'active'
                      ? 'Your turn — speak, tap a reply, or type'
                      : callStatus === 'ringing'
                        ? 'Ringing front desk line...'
                        : 'Tap the green Call button to start'}
              </p>
            </div>

            {/* Big Call / End Call Button */}
            <div className="flex items-center justify-center gap-4">
              {callStatus === 'idle' || callStatus === 'ended' ? (
                <button
                  type="button"
                  onClick={startCall}
                  className="inline-flex flex-col items-center justify-center w-24 h-24 rounded-full bg-[#14B8A6] hover:bg-teal-400 text-[#041311] transition-transform duration-150 active:scale-95 shadow-lg shadow-teal-950/50 cursor-pointer"
                  aria-label="Start live call demo"
                >
                  <Phone className="w-8 h-8 mb-1" aria-hidden="true" />
                  <span className="text-xs font-bold">
                    {callStatus === 'ended' ? 'Call Again' : 'Call'}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={callStatus !== 'active'}
                    className={`inline-flex flex-col items-center justify-center w-20 h-20 rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                      isListening
                        ? 'bg-[#D4AF37] border-[#D4AF37] text-[#110E05]'
                        : 'bg-[#131B24] border-white/15 text-white hover:border-teal-400'
                    }`}
                    aria-label={isListening ? 'Stop listening' : 'Speak with microphone'}
                  >
                    {isListening ? (
                      <Mic className="w-6 h-6 mb-0.5" aria-hidden="true" />
                    ) : (
                      <MicOff className="w-6 h-6 mb-0.5 text-slate-300" aria-hidden="true" />
                    )}
                    <span className="text-[11px] font-semibold">
                      {isListening ? 'Listening' : 'Speak'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={endCall}
                    className="inline-flex flex-col items-center justify-center w-20 h-20 rounded-full bg-rose-600 hover:bg-rose-500 text-white transition-transform duration-150 active:scale-95 cursor-pointer"
                    aria-label="End call"
                  >
                    <PhoneOff className="w-6 h-6 mb-0.5" aria-hidden="true" />
                    <span className="text-[11px] font-semibold">End Call</span>
                  </button>
                </>
              )}
            </div>

            {!micSupported && (
              <p className="mt-4 text-xs text-slate-400">
                Browser voice input isn’t available here — quick-reply buttons and typing
                work seamlessly.
              </p>
            )}
            {micNotice && (
              <p className="mt-3 text-xs text-amber-300" role="status">
                {micNotice}
              </p>
            )}
          </div>

          {/* Booking Confirmation Summary Card */}
          {bookedAppointment && sheetResult && (
            <div className="rounded-2xl border border-teal-500/40 bg-[#0D1A1C] p-6 animate-fade-up">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <p className="text-xs font-medium text-teal-300 mb-1">
                    Appointment Confirmed
                  </p>
                  <h3 className="font-display text-2xl font-semibold text-white">
                    Booking ID:{' '}
                    <span className="font-mono-tabular text-[#D4AF37]">
                      {bookedAppointment.bookingId}
                    </span>
                  </h3>
                </div>
                <CheckCircle2 className="w-7 h-7 text-teal-400 shrink-0" aria-hidden="true" />
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm mb-5">
                <div>
                  <dt className="text-slate-400 text-xs">Client</dt>
                  <dd className="text-white font-medium mt-0.5">
                    {bookedAppointment.customerName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 text-xs">Phone</dt>
                  <dd className="font-mono-tabular text-white mt-0.5">
                    {bookedAppointment.phone}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 text-xs">Service</dt>
                  <dd className="text-white font-medium mt-0.5">
                    {bookedAppointment.serviceName}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400 text-xs">When</dt>
                  <dd className="text-white font-medium mt-0.5">
                    {formatReadableDate(bookedAppointment.date)} · {bookedAppointment.time}
                  </dd>
                </div>
              </dl>

              {/* Honest Save Status */}
              <div
                className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2.5 ${
                  sheetResult.status === 'synced'
                    ? 'border-teal-500/40 bg-teal-500/10 text-teal-200'
                    : sheetResult.status === 'not_configured'
                      ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-amber-100'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {sheetResult.status === 'synced' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-300" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div>
                  <p className="font-semibold">
                    {sheetResult.status === 'synced'
                      ? 'Saved to CRM + Google Sheets'
                      : sheetResult.status === 'not_configured'
                        ? 'Saved to CRM (Google Sheets not linked yet)'
                        : 'Saved to CRM (Google Sheets sync failed)'}
                  </p>
                  <p className="text-xs opacity-90 mt-0.5">{sheetResult.message}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={startCall}
                className="mt-4 inline-flex items-center justify-center gap-2 min-h-[48px] w-full rounded-xl border border-white/15 hover:border-white/35 text-sm font-semibold text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Start Another Call</span>
              </button>
            </div>
          )}

          {/* Live Workflow Nodes */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E141B] p-5 sm:p-6">
            <h3 className="font-display text-base font-semibold text-white mb-4">
              Live Booking Workflow
            </h3>
            <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {WORKFLOW_NODES.map((node, index) => {
                const state = workflow[node.key];
                const Icon = node.icon;
                return (
                  <li
                    key={node.key}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-sm transition-colors ${
                      state === 'done'
                        ? 'border-teal-500/40 bg-teal-500/10 text-teal-200'
                        : state === 'warning'
                          ? 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-amber-200'
                          : state === 'active'
                            ? 'border-[#14B8A6] bg-[#132224] text-white'
                            : 'border-white/[0.06] bg-[#0A0F14] text-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate font-medium">
                        {index + 1}. {node.label}
                      </span>
                    </div>
                    <span className="text-xs font-medium shrink-0">
                      {state === 'done' ? (
                        <Check className="w-4 h-4 text-teal-300" aria-label="Done" />
                      ) : state === 'warning' ? (
                        'Pending URL'
                      ) : state === 'active' ? (
                        'Active'
                      ) : (
                        'Waiting'
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        {/* Right: Live Transcript + Quick Replies + Text Input */}
        <div className="lg:col-span-7 flex flex-col rounded-2xl border border-white/[0.08] bg-[#0E141B] overflow-hidden min-h-[480px] lg:min-h-[680px]">
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Live Call Transcript
              </h2>
              <p className="text-xs text-slate-400">
                Every message appears here as you speak or tap replies
              </p>
            </div>
            {selectedService && (
              <span className="text-xs font-medium text-[#D4AF37] truncate max-w-[160px]">
                {selectedService.name}
              </span>
            )}
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[460px] lg:max-h-[520px]">
            {transcript.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4">
                <Phone className="w-9 h-9 text-slate-600 mb-3" aria-hidden="true" />
                <p className="text-base font-medium text-slate-300 mb-1">
                  No call in progress
                </p>
                <p className="text-sm text-slate-400 max-w-sm">
                  Tap <strong className="text-white">Call</strong> to greet the AI
                  receptionist and walk through a real booking.
                </p>
              </div>
            ) : (
              transcript.map((msg) => {
                if (msg.sender === 'system') {
                  return (
                    <div
                      key={msg.id}
                      className="text-center text-xs text-slate-400 py-1"
                    >
                      {msg.text} · {msg.timestamp}
                    </div>
                  );
                }

                const isAi = msg.sender === 'ai';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isAi ? 'items-start' : 'items-end'} animate-fade-up`}
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-400 mb-1 px-1">
                      <span className={isAi ? 'text-teal-300 font-medium' : 'text-[#D4AF37] font-medium'}>
                        {isAi ? 'AI Receptionist' : 'You'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">{msg.timestamp}</span>
                    </div>
                    <div
                      className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm sm:text-base leading-relaxed ${
                        isAi
                          ? 'bg-[#131B24] border border-white/[0.08] text-slate-100 rounded-tl-sm'
                          : 'bg-[#14B8A6] text-[#041311] font-medium rounded-tr-sm'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={transcriptEndRef} />
          </div>

          {/* Quick-reply buttons + Text input */}
          <div className="p-4 sm:p-5 border-t border-white/[0.08] bg-[#0B1016] space-y-3">
            {quickReplies.length > 0 && (
              <div>
                <p className="text-xs text-slate-400 mb-2">Tap a quick reply:</p>
                <div className="flex flex-wrap gap-2">
                  {quickReplies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleUserReply(reply)}
                      className="min-h-[44px] px-4 rounded-xl border border-teal-500/35 bg-[#101D20] hover:bg-teal-500/20 text-sm font-medium text-teal-100 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={textInput}
                disabled={callStatus !== 'active' || isSaving}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={
                  callStatus === 'active'
                    ? 'Type your reply (e.g. Facial, Tomorrow, 5 PM)...'
                    : 'Start the call to reply...'
                }
                className="flex-1 min-w-0 min-h-[48px] px-4 rounded-xl bg-[#080C10] border border-white/15 text-white placeholder:text-slate-500 text-base focus:border-teal-400 focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={callStatus !== 'active' || !textInput.trim() || isSaving}
                className="inline-flex items-center justify-center min-w-[48px] min-h-[48px] px-4 rounded-xl bg-[#14B8A6] hover:bg-teal-400 text-[#041311] font-semibold transition-colors disabled:opacity-40 cursor-pointer shrink-0"
                aria-label="Send reply"
              >
                <Send className="w-5 h-5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
