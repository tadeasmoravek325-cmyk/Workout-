import { describe, expect, it } from 'vitest';
import { BELL_LEVEL, bellSamples, wavBytes } from '../bell';

describe('rest bell', () => {
  const s = bellSamples();
  it('is a couple of seconds of audio that never clips', () => {
    expect(s.length).toBeGreaterThan(22050 * 2);
    expect(Math.max(...s.map(Math.abs))).toBeLessThanOrEqual(0.98);
  });
  it('is loud: the average level is well above a plain peak-normalised bell', () => {
    const first = s.slice(0, 22050);
    const rms = Math.sqrt(first.reduce((a, x) => a + x * x, 0) / first.length);
    expect(rms).toBeGreaterThan(0.2);
  });
  it('rings out: the second half is much quieter than the strike', () => {
    const rms = (a: Float32Array) => Math.sqrt(a.reduce((x, y) => x + y * y, 0) / a.length);
    expect(rms(s.slice(s.length - 6000))).toBeLessThan(rms(s.slice(0, 6000)) / 4);
  });
  it('writes a valid mono 16-bit WAV', () => {
    const w = wavBytes(s);
    const dv = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...w.slice(8, 12))).toBe('WAVE');
    expect(dv.getUint16(22, true)).toBe(1); // mono
    expect(dv.getUint16(34, true)).toBe(16);
    expect(dv.getUint32(40, true)).toBe(s.length * 2);
    expect(w.length).toBe(44 + s.length * 2);
  });
  it('has three volume steps up to full scale', () => {
    expect(BELL_LEVEL.normal).toBeLessThan(BELL_LEVEL.loud);
    expect(BELL_LEVEL.loud).toBeLessThan(BELL_LEVEL.max);
    expect(BELL_LEVEL.max).toBeLessThanOrEqual(1);
  });
});
