import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BUSINESS_INFO } from '../config';
import { Waveform } from '../components/Waveform';
import { formatReadableDate, getOffsetDateISO } from '../data/seed';
import { ADVANCE_AMOUNT_PKR, formatPkr, getServiceTotalPkr } from '../lib/jazzcash';
import { primeAudio, speak, stopSpeaking } from '../lib/voice';
import type { CrmStore } from '../store/crmStore';
import type {
  Appointment,
  CallLanguageMode,
  ServiceItem,
  SheetSyncResult,
  TranscriptMessage,
} from '../types';

interface DemoCallPageProps {
  store: CrmStore;
  preselectedServiceSlug?: string | null;
  onNavigate: (path: string) => void;
}

type ActiveMode = 'choice' | 'call' | 'chat' | 'ended';
type ConversationStep =
  | 'idle'
  | 'ask_service'
  | 'ask_day'
  | 'offer_slots'
  | 'ask_name'
  | 'ask_phone'
  | 'confirm'
  | 'payment_choice'
  | 'cancelled';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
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
  abort: () => void;
}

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
  mode: CallLanguageMode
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
      ? `Salon rozana subah 9 baje se raat 9 baje tak khulta hai (${BUSINESS_INFO.hours}). AI reception 24/7 active hai.`
      : `We are open daily, ${BUSINESS_INFO.hours}. Our AI receptionist answers 24/7.`;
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
  mode: CallLanguageMode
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

export function DemoCallPage({
  store,
  preselectedServiceSlug,
  onNavigate,
}: DemoCallPageProps) {
  const preselectedService = useMemo(() => {
    if (!preselectedServiceSlug) return null;
    return store.services.find((s) => s.slug === preselectedServiceSlug) || null;
  }, [preselectedServiceSlug, store.services]);

  const [mode, setMode] = useState<ActiveMode>('choice');
  const [languageMode, setLanguageMode] = useState<CallLanguageMode>('bilingual');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [micMuted, setMicMuted] = useState(false);

  const [step, setStep] = useState<ConversationStep>('idle');
  const [seconds, setSeconds] = useState(0);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micUnavailable, setMicUnavailable] = useState(false);
  const [micStartTimedOut, setMicStartTimedOut] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [lastAiText, setLastAiText] = useState('');
  const [textInput, setTextInput] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(
    preselectedService
  );
  const [selectedDateISO, setSelectedDateISO] = useState<string>(getOffsetDateISO(0));
  const [selectedDateLabel, setSelectedDateLabel] = useState<string>('Today');
  const [offeredSlots, setOfferedSlots] = useState<string[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');

  const [bookedAppointment, setBookedAppointment] = useState<Appointment | null>(null);
  const [sheetResult, setSheetResult] = useState<SheetSyncResult | null>(null);
  const [followUpLogged, setFollowUpLogged] = useState(false);

  // Refs for reliable continuous recognition loop & timers
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const restartTimerRef = useRef<number | null>(null);
  const micWatchdogRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const silencePromptedForStepRef = useRef<string>('');
  const greetingInProgressRef = useRef(false);
  const modeRef = useRef<ActiveMode>('choice');
  const micMutedRef = useRef(false);
  const isAiSpeakingRef = useRef(false);
  const isListeningRef = useRef(false);
  const handleReplyRef = useRef<(raw: string) => Promise<void>>(async () => {});
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const micSupported = useMemo(() => detectSpeechRecognition() !== null, []);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);
  useEffect(() => {
    isAiSpeakingRef.current = isAiSpeaking;
  }, [isAiSpeaking]);
  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    if (preselectedService && mode === 'choice') {
      setSelectedService(preselectedService);
    }
  }, [mode, preselectedService]);

  useEffect(() => {
    if (mode === 'call' || mode === 'chat') {
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = '';
      };
    }
    return undefined;
  }, [mode]);

  useEffect(() => {
    if (mode !== 'call') return;
    const id = window.setInterval(() => setSeconds((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [mode]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcript, mode]);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearMicWatchdog = useCallback(() => {
    if (micWatchdogRef.current !== null) {
      window.clearTimeout(micWatchdogRef.current);
      micWatchdogRef.current = null;
    }
  }, []);

  const stopRecognitionHard = useCallback(() => {
    shouldKeepListeningRef.current = false;
    clearMicWatchdog();
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    isListeningRef.current = false;
    setInterimText('');
  }, [clearMicWatchdog]);

  const startContinuousRecognition = useCallback(
    (opts?: { allowDuringAi?: boolean }) => {
      const allowDuringAi = Boolean(opts?.allowDuringAi);
      const SpeechRec = detectSpeechRecognition();
      if (!SpeechRec) {
        clearMicWatchdog();
        setMicUnavailable(true);
        setMicStartTimedOut(true);
        return;
      }
      if (modeRef.current !== 'call' || micMutedRef.current) {
        return;
      }
      if (!allowDuringAi && isAiSpeakingRef.current) {
        return;
      }

      shouldKeepListeningRef.current = true;

      // Guarantee 'Starting mic…' never lasts more than 3 seconds
      clearMicWatchdog();
      micWatchdogRef.current = window.setTimeout(() => {
        if (modeRef.current === 'call' && !micMutedRef.current && !isListeningRef.current) {
          setMicStartTimedOut(true);
          setMicUnavailable(true);
        }
      }, 3000);

      // Avoid duplicate instances
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }

      try {
        const rec = new SpeechRec();
        rec.lang = languageMode === 'roman_urdu' ? 'en-PK' : 'en-US';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;

        rec.onstart = () => {
          clearMicWatchdog();
          setIsListening(true);
          isListeningRef.current = true;
          setMicUnavailable(false);
          setMicStartTimedOut(false);
        };

        rec.onresult = (event) => {
          // Ignore echo during the initial AI greeting so greeting always finishes audibly
          if (greetingInProgressRef.current) {
            return;
          }

          // Barge-in: cancel AI voice immediately if user starts speaking
          if (isAiSpeakingRef.current) {
            stopSpeaking();
            setIsAiSpeaking(false);
            isAiSpeakingRef.current = false;
          }
          clearSilenceTimer();

          let finalText = '';
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i];
            const phrase = result?.[0]?.transcript || '';
            if (result?.isFinal) {
              finalText += ` ${phrase}`;
            } else {
              interim += ` ${phrase}`;
            }
          }

          setInterimText(interim.trim());

          const cleanedFinal = finalText.trim();
          if (cleanedFinal) {
            setInterimText('');
            void handleReplyRef.current(cleanedFinal);
          }
        };

        rec.onerror = (evt) => {
          if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed' || evt.error === 'audio-capture') {
            clearMicWatchdog();
            setIsListening(false);
            isListeningRef.current = false;
            setMicUnavailable(true);
            setMicStartTimedOut(true);
            // Keep gentle periodic auto-retry in case user enables mic permission
            if (shouldKeepListeningRef.current && !micMutedRef.current) {
              if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
              restartTimerRef.current = window.setTimeout(() => {
                if (
                  modeRef.current === 'call' &&
                  shouldKeepListeningRef.current &&
                  !isAiSpeakingRef.current &&
                  !micMutedRef.current
                ) {
                  startContinuousRecognition();
                }
              }, 4500);
            }
            return;
          }

          // Transient error (no-speech, aborted, network, etc.) — fall back cleanly & auto-restart
          if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
            setMicUnavailable(true);
            setMicStartTimedOut(true);
          }
          if (shouldKeepListeningRef.current && !micMutedRef.current) {
            if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
            restartTimerRef.current = window.setTimeout(() => {
              if (
                modeRef.current === 'call' &&
                shouldKeepListeningRef.current &&
                !isAiSpeakingRef.current &&
                !micMutedRef.current
              ) {
                startContinuousRecognition();
              }
            }, 400);
          }
        };

        rec.onend = () => {
          setIsListening(false);
          isListeningRef.current = false;
          recognitionRef.current = null;
          if (
            modeRef.current === 'call' &&
            shouldKeepListeningRef.current &&
            !isAiSpeakingRef.current &&
            !micMutedRef.current
          ) {
            if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
            restartTimerRef.current = window.setTimeout(() => {
              if (
                modeRef.current === 'call' &&
                shouldKeepListeningRef.current &&
                !isAiSpeakingRef.current &&
                !micMutedRef.current
              ) {
                startContinuousRecognition();
              }
            }, 300);
          }
        };

        recognitionRef.current = rec;
        rec.start();
      } catch (err) {
        console.warn('[mic] SpeechRecognition failed to start:', err);
        clearMicWatchdog();
        setIsListening(false);
        isListeningRef.current = false;
        setMicUnavailable(true);
        setMicStartTimedOut(true);
        if (shouldKeepListeningRef.current && !micMutedRef.current) {
          if (restartTimerRef.current !== null) window.clearTimeout(restartTimerRef.current);
          restartTimerRef.current = window.setTimeout(() => {
            if (
              modeRef.current === 'call' &&
              shouldKeepListeningRef.current &&
              !isAiSpeakingRef.current &&
              !micMutedRef.current
            ) {
              startContinuousRecognition();
            }
          }, 4000);
        }
      }
    },
    [clearMicWatchdog, clearSilenceTimer, languageMode]
  );

  const scheduleSilencePrompt = useCallback(
    (currentStep: ConversationStep) => {
      clearSilenceTimer();
      if (modeRef.current !== 'call') return;
      if (!['ask_service', 'ask_day', 'offer_slots', 'ask_name', 'ask_phone', 'confirm'].includes(currentStep)) {
        return;
      }
      if (silencePromptedForStepRef.current === currentStep) return;

      silenceTimerRef.current = window.setTimeout(() => {
        if (
          modeRef.current === 'call' &&
          !isAiSpeakingRef.current &&
          !micMutedRef.current &&
          silencePromptedForStepRef.current !== currentStep
        ) {
          silencePromptedForStepRef.current = currentStep;
          const nudge = 'Are you there? Aap sun sakte hain?';
          setLastAiText(nudge);
          setTranscript((prev) => [
            ...prev,
            {
              id: `msg-${Date.now()}`,
              sender: 'ai',
              text: nudge,
              timestamp: nowTimeLabel(),
            },
          ]);
          // Pause mic while speaking nudge, then auto-resume immediately
          if (recognitionRef.current) {
            try {
              recognitionRef.current.onend = null;
              recognitionRef.current.stop();
            } catch {
              // ignore
            }
            recognitionRef.current = null;
          }
          setIsListening(false);
          speak({
            text: nudge,
            languageMode,
            muted: !speakerOn,
            onStart: () => setIsAiSpeaking(true),
            onEnd: () => {
              setIsAiSpeaking(false);
              if (modeRef.current === 'call' && !micMutedRef.current) {
                startContinuousRecognition();
              }
            },
          });
        }
      }, 6000);
    },
    [clearSilenceTimer, languageMode, speakerOn, startContinuousRecognition]
  );

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopSpeaking();
      stopRecognitionHard();
      clearSilenceTimer();
    };
  }, [clearSilenceTimer, stopRecognitionHard]);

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
    (
      text: string,
      nextStepForSilence?: ConversationStep,
      targetMode?: ActiveMode,
      options?: { isGreeting?: boolean }
    ) => {
      const effectiveMode = targetMode ?? modeRef.current;
      appendMessage('ai', text);
      setLastAiText(text);
      clearSilenceTimer();

      if (effectiveMode !== 'call') {
        return;
      }

      const isGreeting = Boolean(options?.isGreeting);
      if (isGreeting) {
        greetingInProgressRef.current = true;
      } else {
        // Pause recognition while AI speaks on follow-up turns to prevent echo
        if (recognitionRef.current) {
          try {
            recognitionRef.current.onend = null;
            recognitionRef.current.stop();
          } catch {
            // ignore
          }
          recognitionRef.current = null;
        }
        setIsListening(false);
        isListeningRef.current = false;
      }

      setIsAiSpeaking(true);
      isAiSpeakingRef.current = true;

      speak({
        text,
        languageMode,
        muted: !speakerOn,
        onStart: () => {
          setIsAiSpeaking(true);
          isAiSpeakingRef.current = true;
        },
        onEnd: () => {
          setIsAiSpeaking(false);
          isAiSpeakingRef.current = false;
          if (isGreeting) {
            greetingInProgressRef.current = false;
          }
          if (modeRef.current === 'call' && !micMutedRef.current) {
            if (!isListeningRef.current) {
              startContinuousRecognition();
            }
            if (nextStepForSilence) {
              // Silence prompt only starts AFTER AI greeting/prompt finishes speaking
              scheduleSilencePrompt(nextStepForSilence);
            }
          }
        },
        onError: () => {
          // Keep speaking flag managed by onEnd so fallback speechSynthesis stays uninterrupted
        },
      });
    },
    [
      appendMessage,
      clearSilenceTimer,
      languageMode,
      scheduleSilencePrompt,
      speakerOn,
      startContinuousRecognition,
    ]
  );

  const beginSession = (chosenMode: 'call' | 'chat') => {
    stopSpeaking();
    stopRecognitionHard();
    clearSilenceTimer();
    silencePromptedForStepRef.current = '';
    greetingInProgressRef.current = false;

    setTranscript([]);
    setSeconds(0);
    setSelectedDateISO(getOffsetDateISO(0));
    setSelectedDateLabel('Today');
    setOfferedSlots([]);
    setSelectedSlot('');
    setCustomerName('');
    setCustomerPhone('');
    setBookedAppointment(null);
    setSheetResult(null);
    setFollowUpLogged(false);
    setMicMuted(false);
    micMutedRef.current = false;
    setMicUnavailable(!micSupported);
    setMicStartTimedOut(!micSupported);
    setTextInput('');
    setMode(chosenMode);
    modeRef.current = chosenMode;

    if (chosenMode === 'call') {
      // Unlock audio element synchronously inside the Call button click gesture
      primeAudio();
    }

    if (preselectedService) {
      setSelectedService(preselectedService);
      setStep('ask_day');
      const pkr = formatPkr(getServiceTotalPkr(preselectedService.price));
      const greeting =
        languageMode === 'english'
          ? `Hello! I'm Noor. You selected ${preselectedService.name} (${pkr}). Which day would you like to come in? Today, tomorrow, or day after tomorrow?`
          : `Assalam-o-Alaikum! Main Noor hoon. Aap ne ${preselectedService.name} (${pkr}) select kiya hai. Kis din aana chahenge? Today, tomorrow, ya parso?`;
      // 1) Speak greeting IMMEDIATELY on Call click (never wait for mic/recognition)
      sayAsAi(greeting, 'ask_day', chosenMode, { isGreeting: true });
    } else {
      setSelectedService(null);
      setStep('ask_service');
      const greeting =
        languageMode === 'english'
          ? `Hello! I'm Noor at ${BUSINESS_INFO.name}. Ask about prices or timings, or tell me which service you want to book.`
          : `Assalam-o-Alaikum! Main Noor hoon, ${BUSINESS_INFO.name} se. Price ya timing pooch sakte hain, ya batayein kaun si service book karni hai?`;
      // 1) Speak greeting IMMEDIATELY on Call click (never wait for mic/recognition)
      sayAsAi(greeting, 'ask_service', chosenMode, { isGreeting: true });
    }

    // 2) Start SpeechRecognition in parallel with a 3-second fallback watchdog
    if (chosenMode === 'call') {
      startContinuousRecognition({ allowDuringAi: true });
    }
  };

  const switchModeKeepingProgress = (targetMode: 'call' | 'chat') => {
    stopSpeaking();
    stopRecognitionHard();
    clearSilenceTimer();
    greetingInProgressRef.current = false;
    isAiSpeakingRef.current = false;
    setIsAiSpeaking(false);
    setMode(targetMode);
    modeRef.current = targetMode;

    if (targetMode === 'call') {
      primeAudio();
      if (!micMutedRef.current) {
        startContinuousRecognition();
        if (step !== 'idle' && step !== 'cancelled') {
          scheduleSilencePrompt(step);
        }
      }
    }
  };

  const endSession = async () => {
    stopSpeaking();
    stopRecognitionHard();
    clearSilenceTimer();
    greetingInProgressRef.current = false;
    isAiSpeakingRef.current = false;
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
        note: `Session ended without paying Rs ${ADVANCE_AMOUNT_PKR}. Follow-up reminder queued.`,
        transcript,
        durationSeconds: seconds,
      });
    } else if (
      (mode === 'call' || mode === 'chat') &&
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
    }

    setMode('ended');
  };

  const createPendingBooking = async (latestTranscript: TranscriptMessage[]) => {
    if (!selectedService || isSaving) return;
    setIsSaving(true);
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
        source: mode === 'chat' ? 'Live Chat' : 'Live Call Demo',
        initialStatus: 'Pending Payment',
      });

      setBookedAppointment(appointment);
      setSheetResult(syncResult);
      setStep('payment_choice');
      const msg =
        languageMode === 'english'
          ? `Booking ${appointment.bookingId} is created as Pending Payment. Please tap Pay Now to pay ${formatPkr(ADVANCE_AMOUNT_PKR)} advance and confirm your slot.`
          : `Booking ${appointment.bookingId} Pending Payment par save ho gayi hai. Confirm karne ke liye Pay Now par tap karein aur ${formatPkr(ADVANCE_AMOUNT_PKR)} advance pay karein.`;
      sayAsAi(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handlePayNowClick = async () => {
    if (!bookedAppointment) return;
    stopSpeaking();
    stopRecognitionHard();
    clearSilenceTimer();
    setFollowUpLogged(true);
    await store.markPendingPaymentFollowUp({
      bookingId: bookedAppointment.bookingId,
      note: 'Caller opened JazzCash checkout from booking screen.',
      transcript,
      durationSeconds: seconds,
    });
    setMode('ended');
    onNavigate(`/pay/${bookedAppointment.bookingId}`);
  };

  const handleCancelBookingClick = async () => {
    if (!bookedAppointment) {
      setStep('cancelled');
      sayAsAi('No problem—no booking was created.');
      return;
    }
    setFollowUpLogged(true);
    const res = await store.cancelBookingByCustomer(
      bookedAppointment.bookingId,
      'Caller cancelled booking during session.'
    );
    setBookedAppointment({ ...bookedAppointment, status: 'Cancelled' });
    setSheetResult(res);
    setStep('cancelled');
    sayAsAi(
      languageMode === 'english'
        ? `Booking ${bookedAppointment.bookingId} has been cancelled.`
        : `Theek hai, booking ${bookedAppointment.bookingId} cancel kar di gayi hai.`
    );
  };

  const handleUserReply = async (rawInput: string) => {
    const text = rawInput.trim();
    if (!text || (modeRef.current !== 'call' && modeRef.current !== 'chat') || isSaving) {
      return;
    }

    // Barge-in when typing/submitting while AI speaks
    if (isAiSpeakingRef.current) {
      stopSpeaking();
      setIsAiSpeaking(false);
    }
    clearSilenceTimer();
    silencePromptedForStepRef.current = '';
    setTextInput('');

    const userMsg = appendMessage('customer', text);
    const updatedTranscript = [...transcript, userMsg];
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
        sayAsAi(
          `Moved to ${nextDate.label}. Open slots are ${slots.slice(0, 4).join(', ')}. Which time suits you?`,
          'offer_slots'
        );
        return;
      }
      const fallbackSlots =
        offeredSlots.length > 0
          ? offeredSlots
          : store.getAvailableSlots(selectedService.id, selectedDateISO);
      setOfferedSlots(fallbackSlots);
      setStep('offer_slots');
      sayAsAi(
        `No problem! For ${selectedDateLabel}, open slots are ${fallbackSlots.slice(0, 4).join(', ')}.`,
        'offer_slots'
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
        sayAsAi(reminder ? `${qaAnswer} ${reminder}` : qaAnswer, step);
        return;
      }
    }

    if (step === 'ask_service') {
      const found = matchService(text, store.services);
      if (!found) {
        sayAsAi(
          'Please pick a service like Signature Facial, Haircut, Hair Color, or Bridal Makeup.',
          'ask_service'
        );
        return;
      }
      setSelectedService(found);
      setStep('ask_day');
      const pkr = formatPkr(getServiceTotalPkr(found.price));
      sayAsAi(
        languageMode === 'english'
          ? `Great choice, ${found.name} (${pkr}). Which day would you like—Today, tomorrow, or day after tomorrow?`
          : `Bohat acha, ${found.name} (${pkr}). Kis din aana chahenge? Today, tomorrow, ya parso?`,
        'ask_day'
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
      sayAsAi(
        languageMode === 'english'
          ? `For ${targetLabel}, open times are ${slots.slice(0, 4).join(', ')}. Which slot works for you?`
          : `${targetLabel} ke liye khali slots hain: ${slots.slice(0, 4).join(', ')}. Kaun sa time book karein?`,
        'offer_slots'
      );
      return;
    }

    if (step === 'offer_slots') {
      const picked = matchSlot(text, offeredSlots);
      if (!picked) {
        sayAsAi(
          `Please choose one of these open times: ${offeredSlots.slice(0, 4).join(', ')}.`,
          'offer_slots'
        );
        return;
      }
      setSelectedSlot(picked);
      setStep('ask_name');
      sayAsAi('Apka naam kya hai? / What is your name?', 'ask_name');
      return;
    }

    if (step === 'ask_name') {
      const cleaned = text
        .replace(/^(my name is|i am|i'm|this is|mera naam|naam)\s+/i, '')
        .replace(/\s+(hai|he)$/i, '')
        .trim();
      if (cleaned.length < 2) {
        sayAsAi('Please say or type your full name.', 'ask_name');
        return;
      }
      setCustomerName(cleaned);
      setStep('ask_phone');
      sayAsAi(
        languageMode === 'english'
          ? `Thank you, ${cleaned}. What is your phone number?`
          : `Shukriya ${cleaned}! Apka phone number kya hai?`,
        'ask_phone'
      );
      return;
    }

    if (step === 'ask_phone') {
      const digits = text.replace(/\D/g, '');
      if (digits.length < 7) {
        sayAsAi('Please share a valid phone number with at least 7 digits.', 'ask_phone');
        return;
      }
      setCustomerPhone(text);
      setStep('confirm');
      sayAsAi(
        languageMode === 'english'
          ? `Let me confirm: ${selectedService?.name} for ${customerName} on ${selectedDateLabel} at ${selectedSlot}, phone ${text}. Payment of ${formatPkr(ADVANCE_AMOUNT_PKR)} confirms the slot. Should I proceed?`
          : `Confirm karein: ${customerName}, ${selectedService?.name}, ${selectedDateLabel} ${selectedSlot}, number ${text}. ${formatPkr(ADVANCE_AMOUNT_PKR)} advance se booking confirm hoti hai. Proceed kar dun?`,
        'confirm'
      );
      return;
    }

    if (step === 'confirm') {
      if (lower.includes('cancel') || lower.includes('no') || lower.includes('nahi')) {
        setStep('cancelled');
        sayAsAi('Understood—no booking was created.');
        return;
      }
      if (lower.includes('change') || lower.includes('badal')) {
        setStep('offer_slots');
        sayAsAi(
          `Sure! Open slots are ${offeredSlots.slice(0, 4).join(', ')}.`,
          'offer_slots'
        );
        return;
      }
      await createPendingBooking(updatedTranscript);
    }
  };

  // Keep ref pointing to latest handler so continuous SpeechRecognition never uses stale state
  handleReplyRef.current = handleUserReply;

  const handleMuteToggle = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    micMutedRef.current = nextMuted;
    if (nextMuted) {
      stopRecognitionHard();
    } else if (modeRef.current === 'call' && !isAiSpeakingRef.current) {
      startContinuousRecognition();
    }
  };

  const handleTextSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleUserReply(textInput);
  };

  const activeServices = store.services.filter((s) => s.active);

  // Quick buttons ONLY for services, days, slots, Yes/No, Pay Now, Cancel (NO names, NO phones, NO Pay Later!)
  const quickButtons: Array<{
    label: string;
    action: () => void;
    tone?: 'primary' | 'gold' | 'danger' | 'default';
  }> = useMemo(() => {
    switch (step) {
      case 'ask_service':
        return activeServices.slice(0, 4).map((s) => ({
          label: s.name,
          action: () => void handleUserReply(s.name),
        }));
      case 'ask_day':
        return ['Today', 'Tomorrow', 'Day after tomorrow', 'This Saturday'].map((day) => ({
          label: day,
          action: () => void handleUserReply(day),
        }));
      case 'offer_slots':
        return offeredSlots.slice(0, 4).map((slot) => ({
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
      default:
        return [];
    }
  }, [activeServices, offeredSlots, step, bookedAppointment]);

  const micStatusLabel = micMuted
    ? 'Mic muted'
    : isAiSpeaking
      ? 'AI speaking…'
      : isListening || micStartTimedOut || micUnavailable || !micSupported
        ? 'Listening…'
        : 'Starting mic…';

  // Choice Screen (One Thing At A Time)
  if (mode === 'choice' || mode === 'ended') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="text-center mb-8">
          <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#14B8A6] to-[#D4AF37] text-[#061110] font-display text-3xl font-bold flex items-center justify-center mx-auto mb-5">
            N
          </div>
          <p className="text-sm font-medium text-[#D4AF37] mb-1">
            {BUSINESS_INFO.name} · 24/7 Reception
          </p>
          <h1 className="font-display text-balance text-[clamp(1.9rem,4vw,3rem)] font-semibold text-white mb-2">
            Book with Noor — AI Receptionist
          </h1>
          <p className="text-base text-slate-300">
            Choose one way to book. You can switch anytime without losing your progress.
          </p>
        </div>

        {preselectedService && (
          <div className="mb-6 rounded-2xl border border-teal-500/40 bg-[#0D1A1C] px-5 py-4 text-center">
            <span className="text-xs text-teal-300 block">Selected Service</span>
            <span className="font-display text-lg font-semibold text-white">
              {preselectedService.name} · {formatPkr(getServiceTotalPkr(preselectedService.price))}
            </span>
          </div>
        )}

        {/* Language selector */}
        <div className="flex justify-center mb-7">
          <div
            className="inline-flex items-center p-1 rounded-xl bg-[#0E141B] border border-white/[0.08]"
            role="group"
            aria-label="Language mode"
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

        {/* Two clean primary cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => beginSession('call')}
            className="rounded-2xl border border-teal-500/40 bg-[#0E141B] hover:bg-[#112022] p-7 text-left flex flex-col justify-between gap-5 transition-colors cursor-pointer"
          >
            <div className="w-14 h-14 rounded-2xl bg-[#14B8A6] text-[#041311] flex items-center justify-center">
              <Phone className="w-7 h-7" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-semibold text-white mb-1">
                Call with AI
              </h2>
              <p className="text-sm text-slate-300">
                Full-screen voice call. Continuous listening—speak naturally without
                re-tapping the mic.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => beginSession('chat')}
            className="rounded-2xl border border-[#D4AF37]/40 bg-[#0E141B] hover:bg-[#1B1811] p-7 text-left flex flex-col justify-between gap-5 transition-colors cursor-pointer"
          >
            <div className="w-14 h-14 rounded-2xl bg-[#D4AF37] text-[#110E05] flex items-center justify-center">
              <MessageSquare className="w-7 h-7" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-semibold text-white mb-1">
                Chat with AI
              </h2>
              <p className="text-sm text-slate-300">
                Simple message chat with tap buttons for services, days, and times—type
                your name &amp; number directly.
              </p>
            </div>
          </button>
        </div>

        {/* Post-session summary if booking was created */}
        {mode === 'ended' && bookedAppointment && (
          <div className="mt-8 rounded-2xl border border-teal-500/40 bg-[#0D1A1C] p-6 animate-fade-up">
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
              <CheckCircle2 className="w-7 h-7 text-teal-400 shrink-0" />
            </div>

            <dl className="grid grid-cols-2 gap-3 text-sm mb-4">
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
              <div className="rounded-xl bg-[#080C10] border border-white/10 px-4 py-2.5 text-xs text-slate-300 mb-4 flex items-center gap-2">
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
                  className="min-h-[48px] flex-1 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Pay Now ({formatPkr(ADVANCE_AMOUNT_PKR)})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode('choice')}
                className="min-h-[48px] px-5 rounded-xl border border-white/15 text-sm font-medium text-white inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Book Again</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // CALL MODE ONLY (Full-screen phone call UI — NO chat panel inside!)
  if (mode === 'call') {
    return (
      <div
        className="fixed inset-0 z-50 bg-gradient-to-b from-[#081317] via-[#060A0E] to-[#090D12] flex flex-col justify-between overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Live call with Noor AI Receptionist"
      >
        {/* Top bar */}
        <div className="shrink-0 px-4 sm:px-6 h-16 flex items-center justify-between border-b border-white/[0.06]">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">
              Noor — AI Receptionist
            </div>
            <div className="font-mono-tabular text-xs text-[#D4AF37]">
              {formatTimer(seconds)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => switchModeKeepingProgress('chat')}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-white/15 bg-white/5 hover:border-teal-400 text-xs sm:text-sm font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowRightLeft className="w-4 h-4 text-teal-300" />
            <span>Switch to Chat</span>
          </button>
        </div>

        {/* Center phone call stage */}
        <div className="flex-1 flex flex-col items-center justify-center px-5 py-6 text-center overflow-y-auto">
          {/* Crisp initials avatar 'N' with teal/gold gradient */}
          <div
            className={`w-32 h-32 sm:w-40 sm:h-40 rounded-full p-1 bg-gradient-to-br from-[#14B8A6] to-[#D4AF37] mb-6 transition-transform duration-300 ${
              isAiSpeaking ? 'scale-[1.04]' : 'scale-100'
            }`}
          >
            <div className="w-full h-full rounded-full bg-[#0B1218] flex items-center justify-center font-display text-5xl sm:text-6xl font-bold text-transparent bg-clip-text bg-gradient-to-br from-teal-300 to-[#E5C158]">
              N
            </div>
          </div>

          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
            Noor — AI Receptionist
          </h2>

          {/* Mic status indicator */}
          <div
            className={`mt-3 inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold border ${
              micMuted
                ? 'border-white/15 bg-white/5 text-slate-300'
                : isAiSpeaking
                  ? 'border-teal-400/50 bg-teal-500/15 text-teal-200'
                  : 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-amber-200'
            }`}
            aria-live="polite"
          >
            {!micMuted && (
              <span
                className={`w-2 h-2 rounded-full animate-pulse ${
                  isAiSpeaking ? 'bg-teal-300' : 'bg-[#D4AF37]'
                }`}
                aria-hidden="true"
              />
            )}
            <span>{micStatusLabel}</span>
          </div>

          <div className="my-6 w-full max-w-xs">
            <Waveform
              state={
                isAiSpeaking ? 'speaking' : isListening && !micMuted ? 'listening' : 'idle'
              }
            />
          </div>

          {(micUnavailable || !micSupported) && !micMuted && (
            <p className="text-xs text-amber-200 max-w-xs mb-3">
              Mic unavailable — tap <strong>Switch to Chat</strong> or allow microphone
            </p>
          )}

          {/* Subtle live subtitle */}
          <div className="max-w-md w-full px-4">
            <p className="text-sm sm:text-base text-slate-200 leading-relaxed min-h-[48px]">
              {interimText ? `“${interimText}”` : lastAiText}
            </p>
          </div>

          {/* Direct Pay Now / Cancel buttons during payment_choice (NO Pay Later) */}
          {step === 'payment_choice' && bookedAppointment && (
            <div className="mt-6 w-full max-w-sm flex flex-col gap-3">
              <button
                type="button"
                onClick={() => void handlePayNowClick()}
                className="min-h-[52px] w-full rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#110E05] font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <CreditCard className="w-5 h-5" />
                <span>Pay Now ({formatPkr(ADVANCE_AMOUNT_PKR)})</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCancelBookingClick()}
                className="min-h-[46px] w-full rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 text-sm font-semibold cursor-pointer"
              >
                Cancel Booking
              </button>
            </div>
          )}
        </div>

        {/* Bottom real phone controls: Mute, Speaker, End Call */}
        <div className="shrink-0 px-6 pb-8 pt-4 border-t border-white/[0.06] bg-[#060A0E]">
          <div className="max-w-xs mx-auto flex items-center justify-around gap-4">
            <button
              type="button"
              onClick={handleMuteToggle}
              className={`w-16 h-16 rounded-full flex flex-col items-center justify-center gap-1 border text-[11px] font-medium cursor-pointer ${
                micMuted
                  ? 'bg-white text-slate-900 border-white'
                  : 'bg-[#131C25] text-white border-white/15 hover:border-teal-400'
              }`}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {micMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              <span>{micMuted ? 'Unmute' : 'Mute'}</span>
            </button>

            <button
              type="button"
              onClick={() => void endSession()}
              className="w-18 h-18 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer"
              aria-label="End call"
            >
              <PhoneOff className="w-7 h-7" />
              <span>End</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !speakerOn;
                setSpeakerOn(next);
                if (!next) {
                  stopSpeaking();
                  greetingInProgressRef.current = false;
                  isAiSpeakingRef.current = false;
                  setIsAiSpeaking(false);
                  if (modeRef.current === 'call' && !micMutedRef.current && !isListeningRef.current) {
                    startContinuousRecognition();
                  }
                }
              }}
              className={`w-16 h-16 rounded-full flex flex-col items-center justify-center gap-1 border text-[11px] font-medium cursor-pointer ${
                speakerOn
                  ? 'bg-[#131C25] text-teal-300 border-teal-500/40'
                  : 'bg-white/5 text-slate-400 border-white/15'
              }`}
              aria-label={speakerOn ? 'Turn speaker off' : 'Turn speaker on'}
            >
              {speakerOn ? <Volume2 className="w-6 h-6" /> : <VolumeX className="w-6 h-6" />}
              <span>{speakerOn ? 'Speaker' : 'Muted'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // CHAT MODE ONLY (Full-screen clean chat UI — NO call controls or waveform!)
  return (
    <div
      className="fixed inset-0 z-50 bg-[#080C10] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Chat with Noor AI Receptionist"
    >
      {/* Header */}
      <div className="shrink-0 h-16 px-4 sm:px-6 border-b border-white/[0.08] bg-[#0B1016] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#14B8A6] to-[#D4AF37] text-[#061110] font-display font-bold text-lg flex items-center justify-center shrink-0">
            N
          </div>
          <div className="min-w-0">
            <div className="font-display text-base font-semibold text-white truncate">
              Noor — AI Receptionist
            </div>
            <div className="text-xs text-slate-400 truncate">
              {selectedService ? selectedService.name : 'Chat Booking'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => switchModeKeepingProgress('call')}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-white/15 bg-white/5 hover:border-teal-400 text-xs sm:text-sm font-medium text-white cursor-pointer whitespace-nowrap"
          >
            <Phone className="w-4 h-4 text-teal-300" />
            <span>Switch to Call</span>
          </button>
          <button
            type="button"
            onClick={() => void endSession()}
            className="w-11 h-11 rounded-xl border border-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
            aria-label="Close chat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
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
                  className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm sm:text-base leading-relaxed ${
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
          <div ref={transcriptEndRef} />
        </div>
      </div>

      {/* Input & Quick Buttons */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#0B1016] px-4 sm:px-6 py-3 sm:py-4">
        <div className="max-w-3xl mx-auto space-y-3">
          {quickButtons.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {quickButtons.map((btn) => (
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

          <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
            <input
              type="text"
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
              <Send className="w-5 h-5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
