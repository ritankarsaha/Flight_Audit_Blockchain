/**
 * NPNT entry type values as defined in the Digital Sky RPAS Guidance Manual.
 * These are the only valid values for LogEntry.entryType.
 */
export type EntryType =
  | 'TAKEOFF/ARM'
  | 'LAND/DISARM'
  | 'TIME_BREACH'
  | 'VOLUME_BREACH'
  | 'HEARTBEAT';

/**
 * A single flight event record. All six fields must be present.
 * Field order matters for serialization — see CLAUDE.md NPNT Reference.
 */
export interface LogEntry {
  /** Event type from the NPNT standard */
  entryType: EntryType;
  /** Unix epoch seconds (integer, no milliseconds) */
  timeStamp: number;
  /** Decimal degrees, positive = East */
  longitude: number;
  /** Decimal degrees, positive = North */
  latitude: number;
  /** Meters above sea level */
  altitude: number;
  /** CRC-16/CCITT-FALSE checksum of the entry fields */
  crc: number;
}

/**
 * The flightLog object body — the part that gets serialized, hashed, and signed.
 */
export interface FlightLog {
  /** Permission Artefact UUID or ObjectId string issued by Digital Sky */
  permissionArtefact: string;
  /**
   * Base64 RSA signature of the PREVIOUS flight log in the chain.
   * Empty string "" for the first flight under a given permission artefact.
   */
  previousLogHash: string;
  /** Ordered array of flight events, chronological */
  logEntries: LogEntry[];
}

/**
 * The complete signed document — what gets submitted to Digital Sky and IPFS.
 */
export interface SignedFlightLog {
  flightLog: FlightLog;
  /** Base64-encoded SHA256withRSA signature over the minified flightLog JSON */
  signature: string;
}

/**
 * RSA-2048 key pair in PEM format (simulates a drone's flight module key).
 */
export interface DroneKeyPair {
  privateKeyPem: string;
  publicKeyPem:  string;
}

/**
 * Mirror of the Solidity FlightRecord struct for TypeScript use.
 */
export interface FlightRecord {
  /** 0x-prefixed 32-byte hex hash (SHA-256 of serialized flightLog) */
  logHash:                string;
  /** Base64-encoded RSA signature */
  signature:              string;
  /** 0x-prefixed 32-byte hex (SHA-256 of permissionArtefact string) */
  permissionArtefactHash: string;
  /** 0x-prefixed 32-byte hex (SHA-256 of previousLogHash string, or ethers.ZeroHash) */
  previousLogHash:        string;
  /** DGCA Unique Identification Number */
  droneId:                string;
  /** Remote Pilot Licence number */
  pilotId:                string;
  /** Unix timestamp of on-chain anchoring */
  timestamp:              number;
  /** IPFS CID URI or mock URI */
  offChainURI:            string;
}

/**
 * Returned by the audit API POST /submit endpoint.
 */
export interface AnchorResult {
  txHash:      string;
  logHash:     string;
  ipfsCid:     string;
  blockNumber: number;
  timestamp:   string;
}

/**
 * Configuration for the flight log generator.
 */
export interface GeneratorConfig {
  permissionArtefactId:       string;
  previousLogHash:            string;   // "" for first flight
  droneId:                    string;
  pilotId:                    string;
  startLat?:                  number;   // default 12.9716 (Bangalore)
  startLon?:                  number;   // default 77.5946
  startAlt?:                  number;   // default 0 meters
  flightDurationSeconds?:     number;   // default 300
  waypointCount?:             number;   // default 8
  heartbeatIntervalSeconds?:  number;   // default 30
}
