interface WaveformProps {
  state: 'idle' | 'ringing' | 'speaking' | 'listening';
  barCount?: number;
}

const HEIGHT_PATTERN = [0.45, 0.72, 0.95, 0.62, 1, 0.78, 0.55, 0.88, 0.66, 0.92, 0.58, 0.8, 0.5, 0.84, 0.64, 0.76, 0.42];

export function Waveform({ state, barCount = 17 }: WaveformProps) {
  const active = state === 'speaking' || state === 'listening' || state === 'ringing';
  const barColor =
    state === 'listening'
      ? 'bg-[#D4AF37]'
      : state === 'speaking'
        ? 'bg-[#14B8A6]'
        : state === 'ringing'
          ? 'bg-teal-400/75'
          : 'bg-white/15';

  return (
    <div
      className="flex items-center justify-center gap-1.5 h-14 px-2 select-none"
      aria-hidden="true"
    >
      {Array.from({ length: barCount }).map((_, index) => {
        const baseScale = HEIGHT_PATTERN[index % HEIGHT_PATTERN.length];
        const delayMs = (index % 7) * 90;
        const durationMs = state === 'speaking' ? 680 + (index % 4) * 110 : state === 'listening' ? 840 + (index % 3) * 130 : 1200;

        return (
          <span
            key={index}
            className={`w-1.5 rounded-full transition-colors duration-200 ${barColor} ${
              active ? 'animate-wave-bar' : ''
            }`}
            style={{
              height: `${Math.round(baseScale * 48)}px`,
              animationDelay: active ? `${delayMs}ms` : undefined,
              animationDuration: active ? `${durationMs}ms` : undefined,
              transform: active ? undefined : 'scaleY(0.28)',
            }}
          />
        );
      })}
    </div>
  );
}
