import { describe, it, expect } from 'vitest';
import { serialize } from './serialize';
import type { FlightLog } from '@ds-blockchain/types';

const KNOWN_LOG: FlightLog = {
  permissionArtefact: '5d7f3121fb31590004f94c29',
  previousLogHash:    '',
  logEntries: [
    {
      entryType: 'TAKEOFF/ARM',
      timeStamp: 1569645275,
      longitude: 77.59,
      latitude:  12.97,
      altitude:  704,
      crc:       719,
    },
    {
      entryType: 'LAND/DISARM',
      timeStamp: 1569652728,
      longitude: 77.59,
      latitude:  12.97,
      altitude:  704,
      crc:       719,
    },
  ],
};

const EXPECTED_SERIALIZED =
  '{"permissionArtefact":"5d7f3121fb31590004f94c29","previousLogHash":"",' +
  '"logEntries":[' +
  '{"entryType":"TAKEOFF/ARM","timeStamp":1569645275,"longitude":77.59,"latitude":12.97,"altitude":704,"crc":719},' +
  '{"entryType":"LAND/DISARM","timeStamp":1569652728,"longitude":77.59,"latitude":12.97,"altitude":704,"crc":719}' +
  ']}';

describe('serialize', () => {
  it('produces the exact expected minified JSON string', () => {
    expect(serialize(KNOWN_LOG)).toBe(EXPECTED_SERIALIZED);
  });

  it('is deterministic — identical output on repeated calls', () => {
    expect(serialize(KNOWN_LOG)).toBe(serialize(KNOWN_LOG));
    expect(serialize({ ...KNOWN_LOG })).toBe(serialize(KNOWN_LOG));
  });

  it('does not contain any whitespace characters', () => {
    const result = serialize(KNOWN_LOG);
    expect(result).not.toMatch(/\s/);
  });

  it('different logs produce different serialized strings', () => {
    const modified: FlightLog = {
      ...KNOWN_LOG,
      logEntries: [
        { ...KNOWN_LOG.logEntries[0], altitude: 705 },
        KNOWN_LOG.logEntries[1],
      ],
    };
    expect(serialize(modified)).not.toBe(serialize(KNOWN_LOG));
  });

  it('empty logEntries serializes correctly', () => {
    const empty: FlightLog = {
      permissionArtefact: 'pa-001',
      previousLogHash:    '',
      logEntries:         [],
    };
    const result = serialize(empty);
    expect(result).toBe(
      '{"permissionArtefact":"pa-001","previousLogHash":"","logEntries":[]}'
    );
  });

  it('enforces entryType field ordering before timeStamp', () => {
    // If field order were wrong, entryType might appear after timeStamp
    const result = serialize(KNOWN_LOG);
    const entryStart = result.indexOf('"entryType"');
    const timeStart  = result.indexOf('"timeStamp"');
    expect(entryStart).toBeLessThan(timeStart);
  });
});
