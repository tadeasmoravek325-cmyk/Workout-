import { describe, expect, it } from 'vitest';
import { afterFirstSentence, firstSentence } from '../format';

describe('firstSentence', () => {
  it('does not cut a decimal number in two', () => {
    const text = 'Stay at 17.5 kg and aim for 12 / 10 / 10. Add weight once every set reaches 15.';
    expect(firstSentence(text)).toBe('Stay at 17.5 kg and aim for 12 / 10 / 10.');
    expect(afterFirstSentence(text)).toBe('Add weight once every set reaches 15.');
  });
  it('returns a single sentence whole', () => {
    expect(firstSentence('Your starting weight. Aim for 8 reps.')).toBe('Your starting weight.');
    expect(firstSentence('Keep every set easy')).toBe('Keep every set easy');
    expect(afterFirstSentence('Keep every set easy')).toBe('');
  });
});
