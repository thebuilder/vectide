import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLORS, COLOR_NAMES, fieldColor } from '../src/game/colors';
import { loadSettings, saveSettings } from '../src/settings';
import { ordinal } from '../src/results';

describe('rider colors', () => {
  it('names every color', () => {
    expect(COLOR_NAMES).toHaveLength(COLORS.length);
    expect(new Set(COLORS).size).toBe(COLORS.length);
  });
  it('never gives a rival the color the player chose', () => {
    for (let chosen = 0; chosen < COLORS.length; chosen++) {
      const field = [0, 1, 2, 3, 4, 5].map((id) => fieldColor(id, chosen));
      expect(field[0]).toBe(COLORS[chosen]);
      expect(new Set(field).size).toBe(6);
    }
  });
});

describe('rider settings', () => {
  afterEach(() => vi.unstubAllGlobals());
  const store = (value: string | null) => {
    let saved = value;
    vi.stubGlobal('localStorage', {
      getItem: () => saved,
      setItem: (_: string, next: string) => (saved = next),
    });
  };
  it('keeps a color and a difficulty', () => {
    store(null);
    saveSettings({ color: 4, difficulty: 'expert' });
    expect(loadSettings()).toEqual({ color: 4, difficulty: 'expert' });
  });
  it('ignores values it does not know', () => {
    for (const value of ['{', 'null', '{"color":99,"difficulty":"brutal"}']) {
      store(value);
      const { color, difficulty } = loadSettings();
      expect(color).toBeUndefined();
      expect(difficulty).toBe('normal');
    }
  });
  it('works when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(loadSettings().difficulty).toBe('normal');
    expect(() => saveSettings({ difficulty: 'easy' })).not.toThrow();
  });
});

describe('finishing places', () => {
  it('reads as English', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
    ]);
  });
});
