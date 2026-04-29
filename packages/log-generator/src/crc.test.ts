import { describe, it, expect } from 'vitest';
import { computeCRC16 } from './crc';

describe('computeCRC16', () => {
  it('returns a number between 0 and 65535', () => {
    const result = computeCRC16({
      entryType: 'TAKEOFF/ARM',
      timeStamp: 1569645275,
      longitude: 77.59,
      latitude: 12.97,
      altitude: 704,
    });
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(0xffff);
    expect(Number.isInteger(result)).toBe(true);
  });

  it('is deterministic — same input always returns same value', () => {
    const entry = {
      entryType: 'HEARTBEAT' as const,
      timeStamp: 1569646000,
      longitude: 77.6012,
      latitude: 12.9834,
      altitude: 52.5,
    };
    expect(computeCRC16(entry)).toBe(computeCRC16(entry));
    expect(computeCRC16(entry)).toBe(computeCRC16({ ...entry }));
  });

  it('different inputs produce different CRC values', () => {
    const base = {
      entryType: 'HEARTBEAT' as const,
      timeStamp: 1569646000,
      longitude: 77.6012,
      latitude: 12.9834,
      altitude: 52.5,
    };
    const modified = { ...base, altitude: 53.5 };
    expect(computeCRC16(base)).not.toBe(computeCRC16(modified));
  });

  it('LAND/DISARM entry returns non-zero CRC', () => {
    const result = computeCRC16({
      entryType: 'LAND/DISARM',
      timeStamp: 1569652728,
      longitude: 77.59,
      latitude: 12.97,
      altitude: 0,
    });
    expect(result).not.toBe(0);
  });
});
