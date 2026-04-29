import { Router, Request, Response } from 'express';
import { ethers } from 'ethers';
import {
  serialize, hashLog, hexToBytes32, verifyFlightLog
} from '@ds-blockchain/hash-signer';
import { getRegistryClient } from '../blockchain';
import { uploadFlightLogBundle } from '../ipfs';
import { SubmitRequestSchema } from '../schemas';

export const submitRouter = Router();

submitRouter.post('/', async (req: Request, res: Response) => {
  // 1. Validate request body
  const parsed = SubmitRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error:  'Invalid request body',
      code:   'VALIDATION_ERROR',
      issues: parsed.error.issues,
    });
  }

  const { signedFlightLog, droneId, pilotId, dronePublicKeyPem } = parsed.data;

  // 2. Verify RSA signature
  const verification = verifyFlightLog(signedFlightLog, dronePublicKeyPem);
  if (!verification.valid) {
    return res.status(400).json({
      error:  'Flight log signature verification failed',
      code:   'INVALID_SIGNATURE',
      reason: verification.reason,
    });
  }

  // 3. Compute hashes
  const logHash   = verification.logHash;
  const bytes32LogHash = hexToBytes32(logHash);

  const serializedPA = signedFlightLog.flightLog.permissionArtefact;
  const paHash = hexToBytes32(hashLog(serializedPA));

  // previousLogHash in the FlightLog is the logHash of the previous flight (64-char hex).
  // Use directly as bytes32; zero-hash for the first flight.
  const prevHashRaw = signedFlightLog.flightLog.previousLogHash;
  const previousLogHash = prevHashRaw && /^[0-9a-fA-F]{64}$/.test(prevHashRaw)
    ? hexToBytes32(prevHashRaw)
    : ethers.ZeroHash;

  // 4. Upload to IPFS
  let ipfsResult;
  try {
    ipfsResult = await uploadFlightLogBundle(signedFlightLog, droneId, pilotId, logHash);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return res.status(502).json({
      error: 'IPFS upload failed',
      code:  'IPFS_ERROR',
      detail: msg,
    });
  }

  // 5. Anchor on-chain
  const signatureBytes = Buffer.from(signedFlightLog.signature, 'base64');
  let anchorReceipt;
  try {
    anchorReceipt = await getRegistryClient().anchorFlightLog({
      logHash:                bytes32LogHash,
      signatureBytes,
      permissionArtefactHash: paHash,
      previousLogHash,
      droneId,
      pilotId,
      offChainURI: ipfsResult.uri,
    });
  } catch (e) {
    const msg: string = e instanceof Error ? e.message : String(e);
    if (msg.includes('Log already anchored')) {
      return res.status(409).json({ error: 'Log already anchored', code: 'DUPLICATE_LOG' });
    }
    if (msg.includes('Chain continuity violation')) {
      return res.status(409).json({ error: 'Chain continuity violation', code: 'CHAIN_BREAK' });
    }
    console.error('anchorFlightLog error:', msg);
    return res.status(500).json({ error: 'Blockchain error', code: 'CHAIN_ERROR', detail: msg });
  }

  return res.status(201).json({
    txHash:      anchorReceipt.txHash,
    logHash,
    ipfsCid:     ipfsResult.cid,
    blockNumber: anchorReceipt.blockNumber,
    timestamp:   new Date().toISOString(),
  });
});
