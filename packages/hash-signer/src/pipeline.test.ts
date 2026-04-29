import { describe, it, expect } from 'vitest';
import { join } from 'path';
import { processFlightLog, verifyFlightLog } from './pipeline';
import { KeyManager } from './keys';
import { FlightLogGenerator } from '@ds-blockchain/log-generator';
import type { FlightLog } from '@ds-blockchain/types';

const FIXTURES = join(__dirname, '..', 'fixtures');

describe('processFlightLog + verifyFlightLog', () => {
  const keys = KeyManager.loadFromDisk(FIXTURES);

  const gen = new FlightLogGenerator({
    permissionArtefactId:    'pa-pipeline-test',
    previousLogHash:         '',
    droneId:                 'IN-UIN-0001',
    pilotId:                 'RPL-001',
    waypointCount:           3,
    flightDurationSeconds:   120,
  });

  it('full pipeline produces a verifiable signed log', () => {
    const rawLog = gen.generateLog();
    const { signedLog, logHash, serialized } = processFlightLog(rawLog, keys.privateKeyPem);

    // logHash is 64-char hex
    expect(logHash).toHaveLength(64);
    expect(logHash).toMatch(/^[0-9a-f]{64}$/);

    // serialized has no whitespace
    expect(serialized).not.toMatch(/\s/);

    // signature is non-empty base64
    expect(signedLog.signature.length).toBeGreaterThan(100);

    // verification passes
    const result = verifyFlightLog(signedLog, keys.publicKeyPem);
    expect(result.valid).toBe(true);
    expect(result.logHash).toBe(logHash);
    expect(result.reason).toBeUndefined();
  });

  it('tampered altitude fails verification', () => {
    const rawLog   = gen.generateLog();
    const { signedLog } = processFlightLog(rawLog, keys.privateKeyPem);

    // Tamper one entry
    const tampered: FlightLog = {
      ...signedLog.flightLog,
      logEntries: signedLog.flightLog.logEntries.map((e, i) =>
        i === 0 ? { ...e, altitude: e.altitude + 999 } : e
      ),
    };
    const tamperedSigned = { ...signedLog, flightLog: tampered };

    const result = verifyFlightLog(tamperedSigned, keys.publicKeyPem);
    expect(result.valid).toBe(false);
    expect(result.reason).toBe('invalid_signature');
  });

  it('wrong public key fails verification', () => {
    const rawLog = gen.generateLog();
    const { signedLog } = processFlightLog(rawLog, keys.privateKeyPem);

    const wrongPair  = KeyManager.generate();
    const result     = verifyFlightLog(signedLog, wrongPair.publicKeyPem);
    expect(result.valid).toBe(false);
  });
});
