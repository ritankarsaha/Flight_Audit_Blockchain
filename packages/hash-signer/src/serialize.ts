import type { FlightLog, LogEntry } from '@ds-blockchain/types';

/**
 * Serializes a FlightLog to the canonical minified JSON string used for
 * hashing and signing per the NPNT Digital Sky specification.
 *
 * Field ordering (CRITICAL — must match exactly):
 *   flightLog level:  permissionArtefact → previousLogHash → logEntries
 *   each logEntry:    entryType → timeStamp → longitude → latitude → altitude → crc
 *
 * The output contains no whitespace. The output is UTF-8 string.
 * Numbers are serialized as-is (no forced decimal places) using JSON.stringify's
 * default number serialization — this matches what the NPNT reference implementation does.
 */
export function serialize(flightLog: FlightLog): string {
  const orderedLog = {
    permissionArtefact: flightLog.permissionArtefact,
    previousLogHash:    flightLog.previousLogHash,
    logEntries: flightLog.logEntries.map(orderEntry),
  };
  return JSON.stringify(orderedLog);
}

function orderEntry(e: LogEntry): Record<string, unknown> {
  return {
    entryType: e.entryType,
    timeStamp: e.timeStamp,
    longitude: e.longitude,
    latitude:  e.latitude,
    altitude:  e.altitude,
    crc:       e.crc,
  };
}
