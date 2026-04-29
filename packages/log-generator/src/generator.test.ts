import { describe, it, expect } from 'vitest';
import { FlightLogGenerator } from './generator';

const BASE_CONFIG = {
  permissionArtefactId:    'test-pa-001',
  previousLogHash:         '',
  droneId:                 'IN-UIN-TEST-0001',
  pilotId:                 'RPL-TEST-001',
  waypointCount:           5,
  flightDurationSeconds:   180,
  heartbeatIntervalSeconds: 20,
};

describe('FlightLogGenerator', () => {
  it('generates correct number of log entries', () => {
    const gen = new FlightLogGenerator(BASE_CONFIG);
    const log = gen.generateLog();
    // 1 TAKEOFF + 5 HEARTBEAT + 1 LAND = 7
    expect(log.logEntries).toHaveLength(7);
  });

  it('first entry is TAKEOFF/ARM, last is LAND/DISARM', () => {
    const log = new FlightLogGenerator(BASE_CONFIG).generateLog();
    expect(log.logEntries[0].entryType).toBe('TAKEOFF/ARM');
    expect(log.logEntries.at(-1)!.entryType).toBe('LAND/DISARM');
  });

  it('all timestamps are strictly increasing', () => {
    const log = new FlightLogGenerator(BASE_CONFIG).generateLog();
    for (let i = 1; i < log.logEntries.length; i++) {
      expect(log.logEntries[i].timeStamp).toBeGreaterThan(
        log.logEntries[i - 1].timeStamp
      );
    }
  });

  it('all CRC values are positive integers', () => {
    const log = new FlightLogGenerator(BASE_CONFIG).generateLog();
    for (const entry of log.logEntries) {
      expect(entry.crc).toBeGreaterThan(0);
      expect(Number.isInteger(entry.crc)).toBe(true);
    }
  });

  it('sets permissionArtefact from config', () => {
    const log = new FlightLogGenerator(BASE_CONFIG).generateLog();
    expect(log.permissionArtefact).toBe('test-pa-001');
  });

  it('first flight has empty previousLogHash', () => {
    const log = new FlightLogGenerator(BASE_CONFIG).generateLog();
    expect(log.previousLogHash).toBe('');
  });

  it('generateChain links logs correctly', () => {
    const serialize = (log: ReturnType<typeof gen.generateLog>) =>
      JSON.stringify({ permissionArtefact: log.permissionArtefact });
    const hash = (s: string) => Buffer.from(s).toString('hex').slice(0, 64);

    const gen = new FlightLogGenerator(BASE_CONFIG);
    const chain = gen.generateChain(3, serialize, hash);

    expect(chain).toHaveLength(3);
    expect(chain[0].previousLogHash).toBe('');
    expect(chain[1].previousLogHash).toBe(hash(serialize(chain[0])));
    expect(chain[2].previousLogHash).toBe(hash(serialize(chain[1])));
  });
});
