/**
 * The rest-over bell. A bell is synthesised once into a WAV file and played through an audio element, not through Web
 * Audio: on iOS an audio element keeps playing with the silent switch on and through headphones, and the audio session
 * type "ambient" mixes it with whatever else is playing (music, a podcast) without pausing that.
 * Everything is feature-checked and falls back to the plain beep.
 */

export type BellVolume = 'normal' | 'loud' | 'max';
export const BELL_LEVEL: Record<BellVolume, number> = { normal: 0.2, loud: 0.35, max: 0.6 };

const RATE = 22050;

/** Bell partials: frequency ratio, loudness, decay time in seconds. Inharmonic ratios are what makes it ring like a bell. */
const PARTIALS: [number, number, number][] = [
  [1, 1, 2.4],
  [2.0, 0.55, 1.9],
  [2.76, 0.7, 1.5],
  [5.4, 0.4, 1.0],
  [8.93, 0.25, 0.6],
];

/** PCM samples (-1..1) of two bell strikes. Pushed hard into a soft clip so it is loud without distorting harshly. */
export function bellSamples(fundamental = 1046.5): Float32Array {
  const dur = 2.6;
  const out = new Float32Array(Math.floor(RATE * dur));
  for (const start of [0, 0.5]) {
    const first = Math.floor(start * RATE);
    for (let i = first; i < out.length; i++) {
      const t = (i - first) / RATE;
      let v = 0;
      for (const [ratio, amp, decay] of PARTIALS) v += amp * Math.exp(-t / (decay / 3)) * Math.sin(2 * Math.PI * fundamental * ratio * t);
      // A short attack avoids a click.
      out[i] += v * Math.min(1, t / 0.004) * (start === 0 ? 1 : 0.8);
    }
  }
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  // Soft clip: raises the average loudness well above a plain peak-normalised bell.
  const drive = 1.5 / (peak || 1);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * drive) * 0.9;
  return out;
}

/** Mono 16-bit WAV bytes. */
export function wavBytes(samples: Float32Array, rate = RATE): Uint8Array {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Uint8Array(buf);
}

let audio: HTMLAudioElement | null = null;
let bellUrl: string | null = null;

/** A tenth of a second of silence, used to unlock the audio element without making any sound. */
const silentUrl = () => URL.createObjectURL(new Blob([wavBytes(new Float32Array(2205))], { type: 'audio/wav' }));

function element(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  if (!audio) {
    bellUrl = URL.createObjectURL(new Blob([wavBytes(bellSamples())], { type: 'audio/wav' }));
    audio = new Audio(bellUrl);
    audio.preload = 'auto';
  }
  return audio;
}

type SessionLike = { type: string };
const session = (): SessionLike | null => {
  const s = (navigator as unknown as { audioSession?: SessionLike }).audioSession;
  return s ?? null;
};

/** "ambient" mixes with music and podcasts instead of pausing them (the silent switch still mutes it). */
function mixWithMusic() {
  const s = session();
  if (s && s.type !== 'ambient') s.type = 'ambient';
}

/**
 * Call from a tap: iOS only lets an audio element play later, from a timer, once the user has started it. Starts a silent
 * clip (never the bell, so nothing can be heard when a set is ticked) and then switches the element to the bell.
 */
export function primeBell() {
  mixWithMusic();
  const a = element();
  // Unlock again on every tap (iOS can drop the unlock), but never cut a bell that is ringing.
  if (!a || !a.paused) return;
  const silent = silentUrl();
  a.src = silent;
  void a
    .play()
    .then(() => {
      a.pause();
      a.src = bellUrl ?? '';
      a.load();
      URL.revokeObjectURL(silent);
    })
    .catch(() => {
      a.src = bellUrl ?? '';
    });
}

/** Rings the bell. Resolves true when it played, false when the caller should fall back to a beep. */
export async function ringBell(volume: BellVolume): Promise<boolean> {
  const a = element();
  if (!a) return false;
  try {
    mixWithMusic();
    a.volume = BELL_LEVEL[volume];
    if (bellUrl && !a.src.endsWith(bellUrl.slice(bellUrl.lastIndexOf('/')))) {
      a.src = bellUrl;
      a.load();
    }
    a.currentTime = 0;
    await a.play();
    return true;
  } catch {
    try {
      // One retry from a freshly loaded element covers a stale or interrupted one.
      a.load();
      await a.play();
      return true;
    } catch {
      return false;
    }
  }
}
