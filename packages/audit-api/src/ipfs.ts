import type { SignedFlightLog } from '@ds-blockchain/types';
import { config } from './config';

export interface UploadResult {
  cid:  string;
  uri:  string;
  size: number;
}

/**
 * Uploads a flight log ZIP bundle to IPFS via Pinata.
 * When IPFS_MOCK=true, returns a deterministic fake CID (for dev/test).
 */
export async function uploadFlightLogBundle(
  signedLog:  SignedFlightLog,
  droneId:    string,
  pilotId:    string,
  logHash:    string
): Promise<UploadResult> {
  if (config.ipfsMock || process.env['IPFS_MOCK'] === 'true') {
    // Deterministic fake CID derived from logHash (for testing)
    const cid = 'QmMock' + logHash.slice(0, 40).toUpperCase();
    return { cid, uri: `ipfs://${cid}`, size: 1024 };
  }

  // Real Pinata upload — install @pinata/sdk if needed
  throw new Error('Real IPFS upload not implemented — set IPFS_MOCK=true for development');
}

/**
 * Fetches a SignedFlightLog from an IPFS URI or mock URI.
 */
export async function fetchFromIPFS(uri: string): Promise<SignedFlightLog | null> {
  if (uri.startsWith('ipfs://QmMock')) {
    // Mock: we can't actually fetch, return null to indicate unavailable
    return null;
  }

  const cid      = uri.replace('ipfs://', '');
  const url      = `https://gateway.pinata.cloud/ipfs/${cid}/flightlog.json`;

  try {
    const { default: axios } = await import('axios');
    const res = await axios.get<SignedFlightLog>(url, { timeout: 10_000 });
    return res.data;
  } catch {
    return null;
  }
}
