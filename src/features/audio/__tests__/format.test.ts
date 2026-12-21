import { effectiveLimitMs, formatDuration, formatLimit, meteringToLevel, pushLevel, spokenDuration } from '../format';

describe('formatDuration', () => {
  it.each([
    [0, '00:00'],
    [999, '00:00'],
    [5300, '00:05'],
    [65_000, '01:05'],
    [3_599_000, '59:59'],
    [3_725_000, '1:02:05'],
    [-1000, '00:00'],
    [NaN, '00:00'],
  ])('%p ms → %s', (ms, expected) => {
    expect(formatDuration(ms)).toBe(expected);
  });
});

describe('formatLimit / spokenDuration', () => {
  it('formatLimit', () => {
    expect(formatLimit(3600)).toBe('60 Minuten');
    expect(formatLimit(120)).toBe('2 Minuten');
    expect(formatLimit(60)).toBe('1 Minute');
    expect(formatLimit(90)).toBe('90 Sekunden');
    expect(formatLimit(30)).toBe('30 Sekunden');
  });

  it('spokenDuration', () => {
    expect(spokenDuration(0)).toBe('0 Sekunden');
    expect(spokenDuration(1000)).toBe('1 Sekunde');
    expect(spokenDuration(60_000)).toBe('1 Minute');
    expect(spokenDuration(65_000)).toBe('1 Minute 5 Sekunden');
    expect(spokenDuration(125_000)).toBe('2 Minuten 5 Sekunden');
  });
});

describe('meteringToLevel', () => {
  it('bildet dBFS auf 0…1 ab, monoton', () => {
    expect(meteringToLevel(undefined)).toBe(0);
    expect(meteringToLevel(NaN)).toBe(0);
    expect(meteringToLevel(-160)).toBe(0);
    expect(meteringToLevel(-55)).toBe(0);
    expect(meteringToLevel(0)).toBe(1);
    expect(meteringToLevel(-8)).toBe(1);
    let prev = -1;
    for (let db = -60; db <= 0; db += 2) {
      const v = meteringToLevel(db);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      prev = v;
    }
  });
});

describe('effectiveLimitMs', () => {
  it('nimmt das Zeitlimit, wenn es das strengere ist', () => {
    expect(effectiveLimitMs({ maxAudioSeconds: 60, maxAudioBytes: 26_214_400 }, 48_000)).toBe(60_000);
  });

  it('nimmt das Größenlimit (mit 5 % Reserve), wenn es strenger ist', () => {
    // 1 MB bei 48 kbit/s ≈ 166 s; mit 95 % ≈ 157 s
    const ms = effectiveLimitMs({ maxAudioSeconds: 3600, maxAudioBytes: 1_000_000 }, 48_000);
    expect(ms).toBe(Math.floor(((1_000_000 * 0.95 * 8) / 48_000) * 1000));
  });

  it('fällt ohne Limits auf 60 Minuten zurück und liefert mindestens 1 s', () => {
    expect(effectiveLimitMs({ maxAudioSeconds: 0, maxAudioBytes: 0 }, 48_000)).toBe(3_600_000);
    expect(effectiveLimitMs({ maxAudioSeconds: 0.1, maxAudioBytes: 10 }, 48_000)).toBe(1000);
  });
});

describe('pushLevel', () => {
  it('hängt an und begrenzt die Länge, ohne das Original zu verändern', () => {
    const a = [1, 2, 3];
    expect(pushLevel(a, 4, 5)).toEqual([1, 2, 3, 4]);
    expect(pushLevel([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
    expect(pushLevel([], 1, 3)).toEqual([1]);
    expect(a).toEqual([1, 2, 3]);
  });
});

describe('englisch', () => {
  it('formatLimit / spokenDuration', () => {
    expect(formatLimit(3600, 'en')).toBe('60 minutes');
    expect(formatLimit(60, 'en')).toBe('1 minute');
    expect(spokenDuration(65_000, 'en')).toBe('1 minute 5 seconds');
  });
});
