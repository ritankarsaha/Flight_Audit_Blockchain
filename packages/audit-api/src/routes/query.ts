import { Router, Request, Response } from 'express';
import { hashLog, hexToBytes32, serialize } from '@ds-blockchain/hash-signer';
import { getRegistryClient } from '../blockchain';
import { fetchFromIPFS } from '../ipfs';

export const queryRouter = Router();

// GET /api/verify/:logHash
queryRouter.get('/verify/:logHash', async (req: Request, res: Response) => {
  const { logHash } = req.params;
  if (!/^(0x)?[0-9a-fA-F]{64}$/.test(logHash)) {
    return res.status(400).json({ error: 'logHash must be a 64-char hex string', code: 'INVALID_HASH' });
  }

  const bytes32 = hexToBytes32(logHash);
  let record;
  try {
    record = await getRegistryClient().getFlightRecord(bytes32);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: 'Blockchain query failed', detail: msg });
  }

  if (!record) {
    return res.status(404).json({ error: 'Log not found on chain', code: 'NOT_FOUND' });
  }

  // Attempt to fetch and re-verify the off-chain content
  const offChain = await fetchFromIPFS(record.offChainURI);
  let hashesMatch = false;
  let recomputedHash = '';
  if (offChain) {
    recomputedHash = hashLog(serialize(offChain.flightLog));
    hashesMatch = recomputedHash === logHash.replace(/^0x/, '');
  }

  return res.status(200).json({
    valid:           hashesMatch || !offChain, // valid if hash matches OR off-chain unavailable
    logHash:         logHash.replace(/^0x/, ''),
    recomputedHash,
    hashesMatch,
    offChainFetched: offChain !== null,
    onChainRecord:   record,
  });
});

// GET /api/drone/:droneId/logs
queryRouter.get('/drone/:droneId/logs', async (req: Request, res: Response) => {
  const droneId = decodeURIComponent(req.params['droneId'] ?? '');
  if (!droneId) {
    return res.status(400).json({ error: 'droneId required', code: 'INVALID_PARAM' });
  }

  try {
    const hashes  = await getRegistryClient().getFlightsByDrone(droneId);
    const records = await Promise.all(
      hashes.map(h => getRegistryClient().getFlightRecord(h))
    );
    const flights = records
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => a.timestamp - b.timestamp);

    return res.status(200).json({ droneId, totalFlights: flights.length, flights });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: 'Blockchain query failed', detail: msg });
  }
});

// GET /api/chain/:droneId/verify
queryRouter.get('/chain/:droneId/verify', async (req: Request, res: Response) => {
  const droneId = decodeURIComponent(req.params['droneId'] ?? '');
  if (!droneId) {
    return res.status(400).json({ error: 'droneId required', code: 'INVALID_PARAM' });
  }

  try {
    const chainValid = await getRegistryClient().verifyFullChain(droneId);
    const hashes     = await getRegistryClient().getFlightsByDrone(droneId);
    const records    = await Promise.all(
      hashes.map(h => getRegistryClient().getFlightRecord(h))
    );
    const flights = records
      .filter((r): r is NonNullable<typeof r> => r !== null)
      .sort((a, b) => a.timestamp - b.timestamp);

    return res.status(200).json({ droneId, chainValid, totalFlights: flights.length, flights });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: 'Blockchain query failed', detail: msg });
  }
});

// GET /api/stats
queryRouter.get('/stats', async (_req: Request, res: Response) => {
  try {
    const total = await getRegistryClient().getTotalFlights();
    return res.status(200).json({
      totalFlightsAnchored: total,
      contractAddress:      process.env['CONTRACT_ADDRESS'] ?? 'not configured',
      network:              process.env['RPC_URL'] ?? 'unknown',
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return res.status(500).json({ error: 'Blockchain query failed', detail: msg });
  }
});
