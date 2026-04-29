import { describe, it, expect } from 'vitest';
import { join } from 'path';
import { KeyManager } from './keys';

const FIXTURES = join(__dirname, '..', 'fixtures');

describe('KeyManager', () => {
  describe('generate', () => {
    it('returns PEM strings with correct headers', () => {
      const pair = KeyManager.generate();
      expect(pair.privateKeyPem).toContain('-----BEGIN PRIVATE KEY-----');
      expect(pair.publicKeyPem).toContain('-----BEGIN PUBLIC KEY-----');
    });
  });

  describe('sign and verify with fixture keys', () => {
    const keys = KeyManager.loadFromDisk(FIXTURES);
    const message = '{"permissionArtefact":"test","previousLogHash":"","logEntries":[]}';

    it('sign returns a non-empty base64 string', () => {
      const sig = KeyManager.sign(message, keys.privateKeyPem);
      expect(sig.length).toBeGreaterThan(100);
      expect(() => Buffer.from(sig, 'base64')).not.toThrow();
    });

    it('verify returns true for correct signature and key', () => {
      const sig = KeyManager.sign(message, keys.privateKeyPem);
      expect(KeyManager.verify(message, sig, keys.publicKeyPem)).toBe(true);
    });

    it('verify returns false for wrong public key', () => {
      const otherPair = KeyManager.generate();
      const sig = KeyManager.sign(message, keys.privateKeyPem);
      expect(KeyManager.verify(message, sig, otherPair.publicKeyPem)).toBe(false);
    });

    it('verify returns false if message is modified', () => {
      const sig = KeyManager.sign(message, keys.privateKeyPem);
      const tampered = message.replace('test', 'hacked');
      expect(KeyManager.verify(tampered, sig, keys.publicKeyPem)).toBe(false);
    });

    it('verify returns false for empty signature', () => {
      expect(KeyManager.verify(message, '', keys.publicKeyPem)).toBe(false);
    });
  });
});
