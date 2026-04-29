import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import type { DroneKeyPair } from '@ds-blockchain/types';

/**
 * Manages RSA-2048 key pairs for drone flight module simulation.
 * All signing uses SHA256withRSA (SHA-256 digest + RSA-PKCS1v15 padding),
 * which is identical to Java's "SHA256withRSA" algorithm used in NPNT-compliant RFMs.
 */
export class KeyManager {
  /**
   * Generates a new RSA-2048 key pair synchronously.
   * In a real drone, this happens once at manufacturing time in the RFM.
   */
  static generate(): DroneKeyPair {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength:   2048,
      publicKeyEncoding:  { type: 'spki',   format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8',  format: 'pem' },
    });
    return { privateKeyPem: privateKey, publicKeyPem: publicKey };
  }

  /**
   * Saves a key pair to disk as private.pem and public.pem.
   * @param dir  Directory path (created if it doesn't exist)
   */
  static saveToDisk(pair: DroneKeyPair, dir: string): void {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'private.pem'), pair.privateKeyPem, 'utf8');
    writeFileSync(join(dir, 'public.pem'),  pair.publicKeyPem,  'utf8');
  }

  /**
   * Loads a key pair from disk.
   */
  static loadFromDisk(dir: string): DroneKeyPair {
    return {
      privateKeyPem: readFileSync(join(dir, 'private.pem'), 'utf8'),
      publicKeyPem:  readFileSync(join(dir, 'public.pem'),  'utf8'),
    };
  }

  /**
   * Signs a serialized flight log using SHA256withRSA.
   * @param serialized    The minified JSON string from serialize()
   * @param privateKeyPem PKCS#8 PEM private key
   * @returns             Base64-encoded signature
   */
  static sign(serialized: string, privateKeyPem: string): string {
    const sig = cryptoSign(
      'SHA256',
      Buffer.from(serialized, 'utf8'),
      privateKeyPem
    );
    return sig.toString('base64');
  }

  /**
   * Verifies a SHA256withRSA signature.
   * @param serialized       The minified JSON string (must be identical to what was signed)
   * @param signatureBase64  Base64-encoded signature from sign()
   * @param publicKeyPem     SPKI PEM public key
   * @returns                true if signature is valid
   */
  static verify(
    serialized:      string,
    signatureBase64: string,
    publicKeyPem:    string
  ): boolean {
    try {
      return cryptoVerify(
        'SHA256',
        Buffer.from(serialized, 'utf8'),
        publicKeyPem,
        Buffer.from(signatureBase64, 'base64')
      );
    } catch {
      return false;
    }
  }
}
