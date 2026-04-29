import { describe, it, expect } from 'vitest';
import { hashLog, hashToBuffer, hexToBytes32 } from './hash';

describe('hashLog', () => {
  it('matches known SHA-256 of empty string', () => {
    expect(hashLog('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
  });

  it('returns a 64-character lowercase hex string', () => {
    const hash = hashLog('test input');
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changing one character changes the hash completely', () => {
    const h1 = hashLog('{"test":1}');
    const h2 = hashLog('{"test":2}');
    expect(h1).not.toBe(h2);
    // Avalanche: most bits should differ
    let diffBits = 0;
    for (let i = 0; i < h1.length; i++) {
      if (h1[i] !== h2[i]) diffBits++;
    }
    expect(diffBits).toBeGreaterThan(20);
  });
});

describe('hashToBuffer', () => {
  it('returns a Buffer of exactly 32 bytes', () => {
    const buf = hashToBuffer('some input');
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBe(32);
  });

  it('matches hex output of hashLog', () => {
    const input = 'test serialized log';
    const hex   = hashLog(input);
    const buf   = hashToBuffer(input);
    expect(buf.toString('hex')).toBe(hex);
  });
});

describe('hexToBytes32', () => {
  it('returns 0x-prefixed 66-character string', () => {
    const hash  = hashLog('test');
    const bytes = hexToBytes32(hash);
    expect(bytes).toHaveLength(66);
    expect(bytes.startsWith('0x')).toBe(true);
  });

  it('handles 0x-prefixed input without double-prefixing', () => {
    const hash  = '0x' + hashLog('test');
    const bytes = hexToBytes32(hash);
    expect(bytes.split('0x').length).toBe(2); // only one 0x prefix
  });

  it('throws on wrong-length input', () => {
    expect(() => hexToBytes32('abc')).toThrow();
  });
});
