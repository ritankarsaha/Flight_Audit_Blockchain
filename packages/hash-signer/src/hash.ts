import { createHash } from 'crypto';

/**
 * Computes SHA-256 of the input string (UTF-8 encoded).
 * Returns lowercase hex-encoded hash (64 characters).
 */
export function hashLog(serialized: string): string {
  return createHash('sha256').update(serialized, 'utf8').digest('hex');
}

/**
 * Computes SHA-256 and returns a raw 32-byte Buffer.
 * Required for encoding as Solidity bytes32 via ethers.js.
 */
export function hashToBuffer(serialized: string): Buffer {
  return createHash('sha256').update(serialized, 'utf8').digest();
}

/**
 * Converts a 64-character lowercase hex hash to a 0x-prefixed bytes32 string.
 * Used as input to ethers.js contract calls expecting bytes32 parameters.
 */
export function hexToBytes32(hexHash: string): string {
  const clean = hexHash.startsWith('0x') ? hexHash.slice(2) : hexHash;
  if (clean.length !== 64) {
    throw new Error(`Expected 64-char hex, got ${clean.length} chars`);
  }
  return '0x' + clean;
}
