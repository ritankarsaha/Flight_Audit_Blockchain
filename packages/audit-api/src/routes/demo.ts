import { Router, Request, Response } from 'express';
import { join } from 'path';
import { KeyManager, processFlightLog, hashLog, hexToBytes32 } from '@ds-blockchain/hash-signer';
import { FlightLogGenerator } from '@ds-blockchain/log-generator';
import { ethers } from 'ethers';
import { uploadFlightLogBundle } from '../ipfs';
import { getRegistryClient } from '../blockchain';

export const demoRouter = Router();

const FIXTURES_DIR = join(__dirname, '../../../hash-signer/fixtures');

// Per-drone previousLogHash state (persists across requests in same server session)
const prevHashes = new Map<string, string>();

// ── Shared anchor helper ──────────────────────────────────────────────────────

interface FlightParams {
  droneId:               string;
  pilotId:               string;
  permissionArtefactId:  string;
  startLat?:             number;
  startLon?:             number;
  startAlt?:             number;
  waypointCount?:        number;
  flightDurationSeconds?: number;
}

async function anchorOne(params: FlightParams, keys: ReturnType<typeof KeyManager.loadFromDisk>) {
  const {
    droneId, pilotId, permissionArtefactId,
    startLat, startLon, startAlt,
    waypointCount = 4,
    flightDurationSeconds = 180,
  } = params;

  const prevHash = prevHashes.get(droneId) ?? '';

  const gen = new FlightLogGenerator({
    permissionArtefactId,
    previousLogHash: prevHash,
    droneId,
    pilotId,
    startLat,
    startLon,
    startAlt,
    waypointCount,
    flightDurationSeconds,
  });

  const rawLog             = gen.generateLog();
  const { signedLog, logHash } = processFlightLog(rawLog, keys.privateKeyPem);

  const paHash          = hexToBytes32(hashLog(permissionArtefactId));
  const previousLogHash = prevHash && /^[0-9a-fA-F]{64}$/.test(prevHash)
    ? hexToBytes32(prevHash)
    : ethers.ZeroHash;

  const ipfsResult      = await uploadFlightLogBundle(signedLog, droneId, pilotId, logHash);
  const signatureBytes  = Buffer.from(signedLog.signature, 'base64');

  const anchorReceipt = await getRegistryClient().anchorFlightLog({
    logHash:                hexToBytes32(logHash),
    signatureBytes,
    permissionArtefactHash: paHash,
    previousLogHash,
    droneId,
    pilotId,
    offChainURI: ipfsResult.uri,
  });

  prevHashes.set(droneId, logHash);

  // Expose the takeoff coords from the generated log
  const takeoff = rawLog.logEntries[0];
  const land    = rawLog.logEntries[rawLog.logEntries.length - 1];

  return {
    txHash:      anchorReceipt.txHash,
    logHash,
    ipfsCid:     ipfsResult.cid,
    blockNumber: anchorReceipt.blockNumber,
    timestamp:   new Date().toISOString(),
    droneId,
    pilotId,
    takeoffCoords: { lat: takeoff.latitude, lon: takeoff.longitude, alt: takeoff.altitude },
    landCoords:    { lat: land.latitude,    lon: land.longitude,    alt: land.altitude    },
    waypointCount: rawLog.logEntries.length - 2,
  };
}

// ── POST /api/demo/submit — single flight ─────────────────────────────────────

demoRouter.post('/submit', async (req: Request, res: Response) => {
  try {
    const {
      droneId              = 'IN-UIN-DEMO-001',
      pilotId              = 'RPL-DEMO-001',
      permissionArtefactId = 'pa-demo-2026',
      startLat, startLon, startAlt,
      waypointCount, flightDurationSeconds,
    } = req.body as FlightParams;

    const keys   = KeyManager.loadFromDisk(FIXTURES_DIR);
    const result = await anchorOne(
      { droneId, pilotId, permissionArtefactId, startLat, startLon, startAlt, waypointCount, flightDurationSeconds },
      keys,
    );

    return res.status(201).json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: 'Demo submit failed', detail: msg });
  }
});

// ── POST /api/demo/bulk — batch anchor from JSON array ────────────────────────

interface BulkEntry extends FlightParams {
  /** optional — override fixture keys with a different public key (not used in mock) */
  note?: string;
}

interface BulkRequest {
  flights: BulkEntry[];
}

demoRouter.post('/bulk', async (req: Request, res: Response) => {
  const { flights } = req.body as BulkRequest;

  if (!Array.isArray(flights) || flights.length === 0) {
    return res.status(400).json({
      error: 'Invalid payload',
      code:  'VALIDATION_ERROR',
      detail: '`flights` must be a non-empty array of flight configs.',
    });
  }

  if (flights.length > 200) {
    return res.status(400).json({
      error: 'Batch too large',
      code:  'VALIDATION_ERROR',
      detail: 'Maximum 200 flights per bulk request.',
    });
  }

  const keys    = KeyManager.loadFromDisk(FIXTURES_DIR);
  const results: Array<{ index: number; status: 'anchored' | 'failed'; droneId: string } & Record<string, unknown>> = [];

  for (let i = 0; i < flights.length; i++) {
    const entry = flights[i];

    if (!entry.droneId || !entry.pilotId || !entry.permissionArtefactId) {
      results.push({
        index:   i,
        status:  'failed',
        droneId: entry.droneId ?? '(missing)',
        error:   'Missing required field: droneId, pilotId, or permissionArtefactId',
        code:    'VALIDATION_ERROR',
      });
      continue;
    }

    try {
      const r = await anchorOne(entry, keys);
      results.push({ index: i, status: 'anchored', ...r });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      results.push({
        index:   i,
        status:  'failed',
        droneId: entry.droneId,
        error:   msg,
        code:    'ANCHOR_ERROR',
      });
    }
  }

  const anchored = results.filter(r => r.status === 'anchored').length;
  const failed   = results.filter(r => r.status === 'failed').length;

  return res.status(200).json({
    total:    flights.length,
    anchored,
    failed,
    results,
  });
});
