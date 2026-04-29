import { Router, Request, Response } from 'express';
import { join } from 'path';
import { KeyManager, processFlightLog } from '@ds-blockchain/hash-signer';
import { FlightLogGenerator } from '@ds-blockchain/log-generator';
import { ethers } from 'ethers';
import { hashLog, hexToBytes32 } from '@ds-blockchain/hash-signer';
import { uploadFlightLogBundle } from '../ipfs';
import { getRegistryClient } from '../blockchain';

export const demoRouter = Router();

const FIXTURES_DIR = join(__dirname, '../../../hash-signer/fixtures');

// Track previousLogHash per droneId for chaining in the demo
const prevHashes = new Map<string, string>();

demoRouter.post('/submit', async (req: Request, res: Response) => {
  try {
    const { droneId = 'IN-UIN-DEMO-001', pilotId = 'RPL-DEMO-001', permissionArtefactId = 'pa-demo-2026' } = req.body as {
      droneId?: string;
      pilotId?: string;
      permissionArtefactId?: string;
    };

    const keys = KeyManager.loadFromDisk(FIXTURES_DIR);
    const prevHash = prevHashes.get(droneId) ?? '';

    const gen = new FlightLogGenerator({
      permissionArtefactId,
      previousLogHash: prevHash,
      droneId,
      pilotId,
      waypointCount: 3,
      flightDurationSeconds: 120,
    });

    const rawLog = gen.generateLog();
    const { signedLog, logHash } = processFlightLog(rawLog, keys.privateKeyPem);

    const paHash = hexToBytes32(hashLog(permissionArtefactId));
    const previousLogHash = prevHash && /^[0-9a-fA-F]{64}$/.test(prevHash)
      ? hexToBytes32(prevHash)
      : ethers.ZeroHash;

    const ipfsResult = await uploadFlightLogBundle(signedLog, droneId, pilotId, logHash);
    const signatureBytes = Buffer.from(signedLog.signature, 'base64');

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

    return res.status(201).json({
      txHash:      anchorReceipt.txHash,
      logHash,
      ipfsCid:     ipfsResult.cid,
      blockNumber: anchorReceipt.blockNumber,
      timestamp:   new Date().toISOString(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: 'Demo submit failed', detail: msg });
  }
});
