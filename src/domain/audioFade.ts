export const PAUSE_FADE_MS = 800;
export const RESUME_FADE_MS = 250;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Sample a quadratic loudness fade between two [0, 1] volume levels. */
export function sampleAudioFade(from: number, to: number, elapsedMs: number, durationMs: number): number {
  const start = clamp01(from);
  const end = clamp01(to);
  if (durationMs <= 0 || elapsedMs >= durationMs) return end;
  if (elapsedMs <= 0) return start;
  const progress = clamp01(elapsedMs / durationMs);
  if (end < start) {
    const remaining = 1 - progress;
    return clamp01(end + (start - end) * remaining * remaining);
  }
  const eased = 1 - (1 - progress) * (1 - progress);
  return clamp01(start + (end - start) * eased);
}
