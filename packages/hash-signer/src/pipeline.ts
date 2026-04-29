import type { FlightLog, SignedFlightLog } from '@ds-blockchain/types';
import { serialize } from './serialize';
import { hashLog }   from './hash';
import { KeyManager } from './keys';

export interface ProcessResult {
  signedLog:   SignedFlightLog;
  logHash:     string;   // 64-char hex SHA-256
  serialized:  string;   // the minified JSON that was signed
}

export interface VerifyResult {
  valid:      boolean;
  logHash:    string;
  reason?:    'invalid_signature' | 'serialization_error';
}

/**
 * Complete NPNT flight log signing pipeline.
 * Steps: serialize → hash → sign → wrap as SignedFlightLog
 */
export function processFlightLog(
  rawLog:        FlightLog,
  privateKeyPem: string
): ProcessResult {
  const serialized  = serialize(rawLog);
  const logHash     = hashLog(serialized);
  const signature   = KeyManager.sign(serialized, privateKeyPem);
  const signedLog: SignedFlightLog = { flightLog: rawLog, signature };
  return { signedLog, logHash, serialized };
}

/**
 * Verifies a signed flight log's integrity.
 * Re-serializes and re-computes hash, then verifies RSA signature.
 * A false result means either the log was tampered or the wrong key was used.
 */
export function verifyFlightLog(
  signedLog:    SignedFlightLog,
  publicKeyPem: string
): VerifyResult {
  let serialized: string;
  try {
    serialized = serialize(signedLog.flightLog);
  } catch {
    return { valid: false, logHash: '', reason: 'serialization_error' };
  }

  const logHash = hashLog(serialized);
  const valid   = KeyManager.verify(serialized, signedLog.signature, publicKeyPem);

  return {
    valid,
    logHash,
    reason: valid ? undefined : 'invalid_signature',
  };
}
