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
let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAbortController: AbortController | null = null;
let elevenLabsFailedThisSession = false;
let cachedVoices: SpeechSynthesisVoice[] = [];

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

function cleanupAudioElement(): void {
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.onplay = null;
      activeAudio.pause();
      activeAudio.src = '';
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

  const voice = selectBestFemaleEnglishVoice();
  let index = startIndex;
  let started = alreadyStarted;

  const speakNext = () => {
    if (token !== activeSpeechToken) return;
    if (index >= sentences.length) {
      onEnd?.();
      return;
    }

    const chunk = sentences[index];
    index += 1;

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
        if (token !== activeSpeechToken) return;
        if (index >= sentences.length) {
          onEnd?.();
        } else {
          activePauseTimer = window.setTimeout(speakNext, 160);
        }
      };

      utterance.onerror = () => {
        if (token !== activeSpeechToken) return;
        onError?.();
        onEnd?.();
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      onError?.();
      onEnd?.();
    }
  };

  speakNext();
}

async function speakWithElevenLabs(
  sentences: string[],
  token: number,
  languageMode: CallLanguageMode,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: () => void
): Promise<void> {
  const endpoint = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    ELEVENLABS_VOICE_ID
  )}/stream`;
  let started = false;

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
      if (token !== activeSpeechToken || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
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
      try {
        const objectUrl = URL.createObjectURL(blob);
        activeObjectUrl = objectUrl;
        const audio = new Audio(objectUrl);
        activeAudio = audio;

        audio.onplay = () => {
          if (token !== activeSpeechToken) {
            audio.pause();
            resolve(false);
            return;
          }
          if (!started) {
            started = true;
            onStart?.();
          }
        };

        audio.onended = () => {
          cleanupAudioElement();
          resolve(true);
        };

        audio.onerror = () => {
          cleanupAudioElement();
          resolve(false);
        };

        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            cleanupAudioElement();
            resolve(false);
          });
        }
      } catch {
        cleanupAudioElement();
        resolve(false);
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

  if (
    VOICE_PROVIDER === 'elevenlabs' &&
    VOICE_API_KEY.trim() !== '' &&
    !elevenLabsFailedThisSession
  ) {
    void speakWithElevenLabs(sentences, token, languageMode, onStart, onEnd, onError);
    return;
  }

  speakWithBrowserFromIndex(sentences, 0, token, false, languageMode, onStart, onEnd, onError);
}
