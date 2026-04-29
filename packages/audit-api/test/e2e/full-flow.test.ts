import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import axios from 'axios';
import type { Server } from 'http';
import { KeyManager, processFlightLog } from '@ds-blockchain/hash-signer';
import { FlightLogGenerator }           from '@ds-blockchain/log-generator';
import { setupE2E, stopServer, FIXTURES_DIR } from './helpers';

// ── shared state ──────────────────────────────────────────────────────────────
let server:  Server;
let baseUrl: string;
let keys:    ReturnType<typeof KeyManager.loadFromDisk>;

const DRONE_ID = 'IN-UIN-E2E-0001';
const PILOT_ID = 'RPL-E2E-001';
const PA_ID    = 'pa-e2e-test-001';

// ── setup / teardown ──────────────────────────────────────────────────────────
beforeAll(async () => {
  keys = KeyManager.loadFromDisk(FIXTURES_DIR);

  const result = await setupE2E();
  server  = result.server;
  baseUrl = result.baseUrl;
}, 30_000);

afterAll(() => stopServer(server));

// ── helpers ───────────────────────────────────────────────────────────────────
function makeGenerator(prevHash = '') {
  return new FlightLogGenerator({
    permissionArtefactId:    PA_ID,
    previousLogHash:         prevHash,
    droneId:                 DRONE_ID,
    pilotId:                 PILOT_ID,
    waypointCount:           3,
    flightDurationSeconds:   120,
    heartbeatIntervalSeconds: 30,
  });
}

async function submitFlight(prevHash = '') {
  const rawLog         = makeGenerator(prevHash).generateLog();
  const { signedLog }  = processFlightLog(rawLog, keys.privateKeyPem);
  const res = await axios.post(`${baseUrl}/api/submit`, {
    signedFlightLog:   signedLog,
    droneId:           DRONE_ID,
    pilotId:           PILOT_ID,
    dronePublicKeyPem: keys.publicKeyPem,
  });
  return res.data as { txHash: string; logHash: string; ipfsCid: string; blockNumber: number };
}

// ── tests ─────────────────────────────────────────────────────────────────────
describe('E2E — Full stack flow', () => {

  describe('Health check', () => {
    it('GET /health returns 200', async () => {
      const res = await axios.get(`${baseUrl}/health`);
      expect(res.status).toBe(200);
      expect(res.data.status).toBe('ok');
    });
  });

  describe('Single flight — happy path', () => {
    let logHash: string;

    it('POST /api/submit returns 201 with logHash and txHash', async () => {
      const result = await submitFlight();
      logHash = result.logHash;

      expect(result.txHash).toMatch(/^0x[0-9a-fA-F]{64}$/);
      expect(result.logHash).toMatch(/^[0-9a-f]{64}$/);
      expect(result.ipfsCid).toMatch(/^QmMock/);
      expect(result.blockNumber).toBeGreaterThan(0);
    });

    it('GET /api/verify/:logHash returns the anchored record', async () => {
      const res = await axios.get(`${baseUrl}/api/verify/${logHash}`);
      expect(res.status).toBe(200);
      expect(res.data.logHash).toBe(logHash);
      expect(res.data.onChainRecord.droneId).toBe(DRONE_ID);
      expect(res.data.onChainRecord.pilotId).toBe(PILOT_ID);
    });

    it('GET /api/drone/:droneId/logs shows 1 flight', async () => {
      const res = await axios.get(
        `${baseUrl}/api/drone/${encodeURIComponent(DRONE_ID)}/logs`
      );
      expect(res.status).toBe(200);
      expect(res.data.totalFlights).toBeGreaterThanOrEqual(1);
      expect(res.data.flights[0].droneId).toBe(DRONE_ID);
    });
  });

  describe('Chain of 3 flights', () => {
    const chainDroneId = 'CHAIN-E2E-DRONE-001';
    const chainPaId    = 'pa-chain-e2e-001';

    async function submitChainFlight(prevHash: string) {
      const rawLog = new FlightLogGenerator({
        permissionArtefactId:    chainPaId,
        previousLogHash:         prevHash,
        droneId:                 chainDroneId,
        pilotId:                 PILOT_ID,
        waypointCount:           2,
        flightDurationSeconds:   90,
        heartbeatIntervalSeconds: 30,
      }).generateLog();
      const { signedLog } = processFlightLog(rawLog, keys.privateKeyPem);
      const res = await axios.post(`${baseUrl}/api/submit`, {
        signedFlightLog:   signedLog,
        droneId:           chainDroneId,
        pilotId:           PILOT_ID,
        dronePublicKeyPem: keys.publicKeyPem,
      });
      return res.data as { logHash: string; txHash: string };
    }

    it('submits 3 chained flights and chain verifies as valid', async () => {
      const f1 = await submitChainFlight('');
      const f2 = await submitChainFlight(f1.logHash);
      const f3 = await submitChainFlight(f2.logHash);

      expect(f1.txHash).toBeTruthy();
      expect(f2.txHash).toBeTruthy();
      expect(f3.txHash).toBeTruthy();

      const res = await axios.get(
        `${baseUrl}/api/chain/${encodeURIComponent(chainDroneId)}/verify`
      );
      expect(res.status).toBe(200);
      expect(res.data.totalFlights).toBe(3);
      expect(res.data.chainValid).toBe(true);
    });
  });

  describe('Replay attack prevention', () => {
    it('returns 409 when the same log is submitted twice', async () => {
      const rawLog = makeGenerator().generateLog();
      const { signedLog } = processFlightLog(rawLog, keys.privateKeyPem);
      const body = {
        signedFlightLog:   signedLog,
        droneId:           'REPLAY-DRONE',
        pilotId:           PILOT_ID,
        dronePublicKeyPem: keys.publicKeyPem,
      };

      // First submission — should succeed
      const first = await axios.post(`${baseUrl}/api/submit`, body);
      expect(first.status).toBe(201);

      // Second submission — should be rejected
      try {
        await axios.post(`${baseUrl}/api/submit`, body);
        throw new Error('Expected 409');
      } catch (e) {
        const axiosErr = e as { response?: { status: number; data: { code: string } } };
        expect(axiosErr.response?.status).toBe(409);
        expect(axiosErr.response?.data?.code).toBe('DUPLICATE_LOG');
      }
    });
  });

  describe('Invalid signature rejection', () => {
    it('returns 400 for a log signed with the wrong key', async () => {
      const wrongKeys = KeyManager.generate();
      const rawLog    = makeGenerator().generateLog();
      const { signedLog } = processFlightLog(rawLog, wrongKeys.privateKeyPem);

      try {
        await axios.post(`${baseUrl}/api/submit`, {
          signedFlightLog:   signedLog,
          droneId:           DRONE_ID,
          pilotId:           PILOT_ID,
          dronePublicKeyPem: keys.publicKeyPem,
        });
        throw new Error('Expected 400');
      } catch (e) {
        const axiosErr = e as { response?: { status: number; data: { code: string } } };
        expect(axiosErr.response?.status).toBe(400);
        expect(axiosErr.response?.data?.code).toBe('INVALID_SIGNATURE');
      }
    });
  });

  describe('Stats endpoint', () => {
    it('GET /api/stats returns a positive flight count', async () => {
      const res = await axios.get(`${baseUrl}/api/stats`);
      expect(res.status).toBe(200);
      expect(res.data.totalFlightsAnchored).toBeGreaterThan(0);
    });
  });
});
