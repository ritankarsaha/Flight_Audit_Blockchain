import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { join } from 'path';
import { createApp } from '../app';
import { _resetForTesting } from '../blockchain';
import { KeyManager, processFlightLog } from '@ds-blockchain/hash-signer';
import { FlightLogGenerator } from '@ds-blockchain/log-generator';

// Mock the registry client
const mockAnchor    = vi.fn().mockResolvedValue({ txHash: '0xabc', blockNumber: 1, gasUsed: '180000' });
const mockGetRecord = vi.fn().mockResolvedValue(null);
const mockGetFlights = vi.fn().mockResolvedValue([]);
const mockVerify    = vi.fn().mockResolvedValue(true);
const mockTotal     = vi.fn().mockResolvedValue(0);

const mockClient = {
  anchorFlightLog:    mockAnchor,
  getFlightRecord:    mockGetRecord,
  getFlightsByDrone:  mockGetFlights,
  verifyFullChain:    mockVerify,
  getTotalFlights:    mockTotal,
// eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any;

const app = createApp();
const FIXTURES = join(__dirname, '../../../hash-signer/fixtures');
let keys: ReturnType<typeof KeyManager.loadFromDisk>;

beforeAll(() => {
  _resetForTesting(mockClient);
  process.env['IPFS_MOCK'] = 'true';
  keys = KeyManager.loadFromDisk(FIXTURES);
});

afterAll(() => _resetForTesting());

function buildValidBody() {
  const gen = new FlightLogGenerator({
    permissionArtefactId: 'test-pa-unit',
    previousLogHash:      '',
    droneId:              'TEST-DRONE',
    pilotId:              'RPL-001',
    waypointCount:        2,
  });
  const rawLog  = gen.generateLog();
  const { signedLog } = processFlightLog(rawLog, keys.privateKeyPem);
  return {
    signedFlightLog:   signedLog,
    droneId:           'TEST-DRONE',
    pilotId:           'RPL-001',
    dronePublicKeyPem: keys.publicKeyPem,
  };
}

describe('POST /api/submit', () => {
  it('returns 201 with txHash, logHash, ipfsCid on valid submission', async () => {
    mockAnchor.mockResolvedValueOnce({ txHash: '0xdeadbeef', blockNumber: 42, gasUsed: '180000' } as never);
    const res = await request(app).post('/api/submit').send(buildValidBody());
    expect(res.status).toBe(201);
    expect(res.body.txHash).toBe('0xdeadbeef');
    expect(res.body.logHash).toMatch(/^[0-9a-f]{64}$/);
    expect(res.body.ipfsCid).toMatch(/^QmMock/);
  });

  it('returns 400 if signature is invalid (wrong key)', async () => {
    const wrongKeys = KeyManager.generate();
    const body      = { ...buildValidBody(), dronePublicKeyPem: wrongKeys.publicKeyPem };
    const res = await request(app).post('/api/submit').send(body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_SIGNATURE');
  });

  it('returns 400 if required fields are missing', async () => {
    const res = await request(app).post('/api/submit').send({ droneId: 'DRONE' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 409 if log is already anchored', async () => {
    mockAnchor.mockRejectedValueOnce(new Error('Log already anchored') as never);
    const res = await request(app).post('/api/submit').send(buildValidBody());
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('DUPLICATE_LOG');
  });

  it('returns 409 on chain continuity violation', async () => {
    mockAnchor.mockRejectedValueOnce(new Error('Chain continuity violation') as never);
    const res = await request(app).post('/api/submit').send(buildValidBody());
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CHAIN_BREAK');
  });

  it('GET /health returns 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});
