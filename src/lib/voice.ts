/**
 * Voice synthesis abstraction for Noor — AI Receptionist.
 * Uses ElevenLabs streaming TTS as primary voice when configured, with automatic
 * session-level fallback to browser speechSynthesis on any API error, 401/429, or
 * exhausted credits.
 */

import {
  ELEVENLABS_MODEL,
  ELEVENLABS_VOICE_ID,
  ELEVENLABS_VOICE_NAME,
  VOICE_API_KEY,
  VOICE_PROVIDER,
} from '../config';
import type { CallLanguageMode } from '../types';

export interface SpeakOptions {
  text: string;
  languageMode?: CallLanguageMode;
  muted?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
}

export interface VoiceRuntimeStatus {
  provider: string;
  voiceName: string;
  model: string;
  fallbackActive: boolean;
}

let activeSpeechToken = 0;
let activePauseTimer: number | null = null;
let activeChunkWatchdog: number | null = null;
let activeAudio: HTMLAudioElement | null = null;
let sharedAudioElement: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAbortController: AbortController | null = null;
let elevenLabsFailedThisSession = false;
let cachedVoices: SpeechSynthesisVoice[] = [];

// Minimal silent WAV (1 sample) to unlock HTMLAudioElement inside a user click gesture
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const PREFERRED_FEMALE_VOICE_PATTERNS: RegExp[] = [
  /google uk english female/i,
  /microsoft aria.*natural/i,
  /microsoft jenny.*natural/i,
  /microsoft zira.*natural/i,
  /microsoft aria/i,
  /microsoft jenny/i,
  /samantha/i,
  /karen/i,
  /moira/i,
  /victoria/i,
  /tessa/i,
  /microsoft zira/i,
  /google us english/i,
  /female/i,
];

export function getVoiceRuntimeStatus(): VoiceRuntimeStatus {
  return {
    provider:
      VOICE_PROVIDER === 'elevenlabs'
        ? 'ElevenLabs'
        : VOICE_PROVIDER === 'openai'
          ? 'OpenAI'
          : 'Browser',
    voiceName: VOICE_PROVIDER === 'elevenlabs' ? ELEVENLABS_VOICE_NAME : 'System Default',
    model: VOICE_PROVIDER === 'elevenlabs' ? ELEVENLABS_MODEL : 'speechSynthesis',
    fallbackActive: elevenLabsFailedThisSession,
  };
}

/**
 * Unlocks audio playback synchronously inside a user gesture (e.g., clicking Call).
 * Helps prevent autoplay blocking when ElevenLabs audio finishes fetching asynchronously.
 */
export function primeAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    if (!sharedAudioElement) {
      sharedAudioElement = new Audio();
      sharedAudioElement.preload = 'auto';
    }
    sharedAudioElement.src = SILENT_WAV_DATA_URI;
    const p = sharedAudioElement.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (sharedAudioElement && sharedAudioElement.src === SILENT_WAV_DATA_URI) {
          sharedAudioElement.pause();
          sharedAudioElement.currentTime = 0;
        }
      }).catch(() => {
        // Ignore if browser rejects silent unlock; speechSynthesis fallback remains available
      });
    }
  } catch {
    // ignore
  }

  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.resume();
    } catch {
      // ignore
    }
  }
}

function loadVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    loadVoices();
  };
}

export function selectBestFemaleEnglishVoice(): SpeechSynthesisVoice | undefined {
  const voices = loadVoices();
  if (voices.length === 0) return undefined;

  const englishVoices = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
  const pool = englishVoices.length > 0 ? englishVoices : voices;

  for (const pattern of PREFERRED_FEMALE_VOICE_PATTERNS) {
    const match = pool.find((v) => pattern.test(v.name));
    if (match) return match;
  }

  return englishVoices[0] || voices[0];
}

function splitIntoNaturalSentences(text: string): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const rawParts = cleaned.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];

  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.length > 135 && trimmed.includes(',')) {
      const subParts = trimmed.split(/(?<=,)\s+/);
      let current = '';
      for (const sub of subParts) {
        if ((current + ' ' + sub).trim().length > 110 && current) {
          chunks.push(current.trim());
          current = sub;
        } else {
          current = `${current} ${sub}`.trim();
        }
      }
      if (current) chunks.push(current.trim());
    } else {
      chunks.push(trimmed);
    }
  }

  return chunks;
}

const ROMAN_URDU_HINT =
  /\b(assalam|aap|apka|naam|kya|hai|hain|kar|karni|karna|chahte|chahenge|bohat|shukriya|khali|din|kal|parso|aaj|meharbani|barah|baje|nahi|theek|masla|kitni|kab|kahan|khulta)\b/i;

function clearChunkWatchdog(): void {
  if (activeChunkWatchdog !== null) {
    window.clearTimeout(activeChunkWatchdog);
    activeChunkWatchdog = null;
  }
}

function cleanupAudioElement(): void {
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.onplay = null;
      activeAudio.pause();
      if (activeAudio !== sharedAudioElement) {
        activeAudio.src = '';
      }
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // ignore
    }
    activeObjectUrl = null;
  }
}

export function stopSpeaking(): void {
  activeSpeechToken += 1;
  clearChunkWatchdog();
  if (activePauseTimer !== null) {
    window.clearTimeout(activePauseTimer);
    activePauseTimer = null;
  }
  if (activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {
      // ignore
    }
    activeAbortController = null;
  }
  cleanupAudioElement();

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function isBrowserTtsAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function speakWithBrowserFromIndex(
  sentences: string[],
  startIndex: number,
  token: number,
  alreadyStarted: boolean,
  languageMode: CallLanguageMode,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: () => void
): void {
  if (!isBrowserTtsAvailable()) {
    onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.resume();
  } catch {
    // ignore
  }

  const voice = selectBestFemaleEnglishVoice();
  let index = startIndex;
  let started = alreadyStarted;

  if (!started) {
    started = true;
    onStart?.();
  }

  const speakNext = () => {
    clearChunkWatchdog();
    if (token !== activeSpeechToken) return;
    if (index >= sentences.length) {
      onEnd?.();
      return;
    }

    const chunk = sentences[index];
    index += 1;
    let chunkSettled = false;

    const advance = () => {
      if (chunkSettled || token !== activeSpeechToken) return;
      chunkSettled = true;
      clearChunkWatchdog();
      if (index >= sentences.length) {
        onEnd?.();
      } else {
        activePauseTimer = window.setTimeout(speakNext, 140);
      }
    };

    try {
      const utterance = new SpeechSynthesisUtterance(chunk);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = 'en-GB';
      }

      const hasRomanUrdu = languageMode === 'roman_urdu' || ROMAN_URDU_HINT.test(chunk);
      utterance.rate = hasRomanUrdu ? 0.95 : 0.98;
      utterance.pitch = 1.05;

      utterance.onstart = () => {
        if (token !== activeSpeechToken) return;
        if (!started) {
          started = true;
          onStart?.();
        }
      };

      utterance.onend = () => {
        advance();
      };

      utterance.onerror = (evt) => {
        if (token !== activeSpeechToken) return;
        console.warn('[voice] Browser speechSynthesis error:', evt.error);
        onError?.();
        advance();
      };

      // Watchdog prevents silent/headless speechSynthesis stalls from freezing the call UI
      const maxDurationMs = Math.max(4500, chunk.length * 95 + 2500);
      activeChunkWatchdog = window.setTimeout(() => {
        if (token === activeSpeechToken && !chunkSettled) {
          console.warn('[voice] Browser speechSynthesis chunk timed out; advancing.');
          advance();
        }
      }, maxDurationMs);

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('[voice] Browser speechSynthesis exception:', err);
      onError?.();
      advance();
    }
  };

  speakNext();
}

async function speakWithElevenLabs(
  sentences: string[],
  token: number,
  alreadyStarted: boolean,
  languageMode: CallLanguageMode,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: () => void
): Promise<void> {
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    ELEVENLABS_VOICE_ID
  )}/stream`;
  let started = alreadyStarted;

  if (!started) {
    started = true;
    onStart?.();
  }

  for (let i = 0; i < sentences.length; i++) {
    if (token !== activeSpeechToken) return;
    const chunk = sentences[i];

    const controller = new AbortController();
    activeAbortController = controller;

    let blob: Blob;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
          'xi-api-key': VOICE_API_KEY,
        },
        body: JSON.stringify({
          text: chunk,
          model_id: ELEVENLABS_MODEL,
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
          },
        }),
        signal: controller.signal,
      });

      if (token !== activeSpeechToken) return;
      activeAbortController = null;

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        console.warn(
          `[voice] ElevenLabs TTS failed: HTTP ${response.status} ${response.statusText}`,
          errorBody.slice(0, 300)
        );
        // Remember failure for entire session (401/429/credits exhausted/etc.)
        elevenLabsFailedThisSession = true;
        speakWithBrowserFromIndex(
          sentences,
          i,
          token,
          started,
          languageMode,
          onStart,
          onEnd,
          onError
        );
        return;
      }

      blob = await response.blob();
    } catch (err) {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      // Intentional barge-in / mute abort
      if (
        token !== activeSpeechToken ||
        (err instanceof DOMException && err.name === 'AbortError')
      ) {
        return;
      }
      console.warn('[voice] ElevenLabs TTS fetch error:', err);
      elevenLabsFailedThisSession = true;
      speakWithBrowserFromIndex(
        sentences,
        i,
        token,
        started,
        languageMode,
        onStart,
        onEnd,
        onError
      );
      return;
    }

    if (token !== activeSpeechToken) return;

    const playedOk = await new Promise<boolean>((resolve) => {
      let resolved = false;
      const done = (ok: boolean) => {
        if (resolved) return;
        resolved = true;
        clearChunkWatchdog();
        cleanupAudioElement();
        resolve(ok);
      };

      try {
        const objectUrl = URL.createObjectURL(blob);
        activeObjectUrl = objectUrl;
        const audio = sharedAudioElement || new Audio();
        audio.src = objectUrl;
        audio.volume = 1;
        audio.muted = false;
        activeAudio = audio;

        audio.onplay = () => {
          if (token !== activeSpeechToken) {
            audio.pause();
            done(false);
            return;
          }
          if (!started) {
            started = true;
            onStart?.();
          }
        };

        audio.onended = () => {
          done(true);
        };

        audio.onerror = (evt) => {
          console.warn('[voice] ElevenLabs audio element error:', evt);
          done(false);
        };

        // Guard against stalled audio playback events
        activeChunkWatchdog = window.setTimeout(() => {
          if (token === activeSpeechToken && !resolved) {
            console.warn('[voice] ElevenLabs audio playback timed out; falling back.');
            done(false);
          }
        }, Math.max(12000, chunk.length * 140));

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            console.warn('[voice] ElevenLabs audio.play() rejected:', err);
            done(false);
          });
        }
      } catch (err) {
        console.warn('[voice] ElevenLabs audio setup failed:', err);
        done(false);
      }
    });

    if (token !== activeSpeechToken) return;

    if (!playedOk) {
      elevenLabsFailedThisSession = true;
      speakWithBrowserFromIndex(
        sentences,
        i,
        token,
        started,
        languageMode,
        onStart,
        onEnd,
        onError
      );
      return;
    }

    if (i < sentences.length - 1) {
      await new Promise<void>((resolve) => {
        activePauseTimer = window.setTimeout(() => {
          activePauseTimer = null;
          resolve();
        }, 120);
      });
    }
  }

  if (token === activeSpeechToken) {
    onEnd?.();
  }
}

/**
 * Speaks text sentence by sentence in exact order.
 * Uses ElevenLabs streaming TTS first, falling back to browser speechSynthesis
 * for the rest of the session if ElevenLabs errors or runs out of credits.
 */
export function speak(options: SpeakOptions): void {
  const { text, languageMode = 'bilingual', muted = false, onStart, onEnd, onError } = options;

  stopSpeaking();

  if (muted || !text.trim()) {
    onEnd?.();
    return;
  }

  const token = activeSpeechToken;
  const sentences = splitIntoNaturalSentences(text);
  if (sentences.length === 0) {
    onEnd?.();
    return;
  }

  let finished = false;
  const finishOnce = () => {
    if (finished || token !== activeSpeechToken) return;
    finished = true;
    onEnd?.();
  };

  if (
    VOICE_PROVIDER === 'elevenlabs' &&
    VOICE_API_KEY.trim() !== '' &&
    !elevenLabsFailedThisSession
  ) {
    void speakWithElevenLabs(sentences, token, false, languageMode, onStart, finishOnce, onError);
    return;
  }

  speakWithBrowserFromIndex(sentences, 0, token, false, languageMode, onStart, finishOnce, onError);
}
