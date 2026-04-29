import type { LogEntry } from '@ds-blockchain/types';
/**
 * Computes CRC-16/CCITT-FALSE over the concatenated entry fields.
 * Concatenation order: entryType + timeStamp + longitude + latitude + altitude
 * Numbers are concatenated as their string representation (e.g. 77.59 → "77.59").
 */
export declare function computeCRC16(entry: Omit<LogEntry, 'crc'>): number;
//# sourceMappingURL=crc.d.ts.map