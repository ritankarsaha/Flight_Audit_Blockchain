import { ethers } from 'ethers';
import type { FlightRecord } from '@ds-blockchain/types';

// Import the ABI from Hardhat compilation artifacts.
// Path is relative — adjust if your contracts/ dir is elsewhere.
// After compiling: contracts/artifacts/contracts/FlightLogRegistry.sol/FlightLogRegistry.json
import ABI from '../../../contracts/artifacts/contracts/FlightLogRegistry.sol/FlightLogRegistry.json';

export interface AnchorParams {
  logHash:               string;   // hex bytes32
  signatureBytes:        Uint8Array; // raw 256-byte RSA sig
  permissionArtefactHash:string;   // hex bytes32
  previousLogHash:       string;   // hex bytes32 (ethers.ZeroHash for first flight)
  droneId:               string;
  pilotId:               string;
  offChainURI:           string;
}

export interface AnchorReceipt {
  txHash:      string;
  blockNumber: number;
  gasUsed:     string;
}

/**
 * High-level wrapper around FlightLogRegistry.sol.
 * Used by the audit-api package to anchor and query flight records.
 */
export class FlightLogRegistryClient {
  private contract: ethers.Contract;

  constructor(
    contractAddress: string,
    signerOrProvider: ethers.Signer | ethers.Provider
  ) {
    this.contract = new ethers.Contract(contractAddress, ABI.abi, signerOrProvider);
  }

  /**
   * Anchors a flight log on-chain. Caller must be the contract owner.
   * Waits for 1 confirmation.
   */
  async anchorFlightLog(params: AnchorParams): Promise<AnchorReceipt> {
    const tx = await this.contract['anchorFlightLog'](
      params.logHash,
      params.signatureBytes,
      params.permissionArtefactHash,
      params.previousLogHash,
      params.droneId,
      params.pilotId,
      params.offChainURI
    );
    const receipt = await tx.wait(1);
    if (!receipt) throw new Error('Transaction receipt is null — tx may have been dropped');
    return {
      txHash:      receipt.hash,
      blockNumber: receipt.blockNumber,
      gasUsed:     receipt.gasUsed.toString(),
    };
  }

  /** Fetches the on-chain FlightRecord for a logHash. Returns null if not found. */
  async getFlightRecord(logHash: string): Promise<FlightRecord | null> {
    const r = await this.contract['getFlightRecord'](logHash);
    if (r.timestamp === 0n) return null;
    return {
      logHash:                r.logHash,
      signature:              Buffer.from(r.signature.slice(2), 'hex').toString('base64'),
      permissionArtefactHash: r.permissionArtefactHash,
      previousLogHash:        r.previousLogHash,
      droneId:                r.droneId,
      pilotId:                r.pilotId,
      timestamp:              Number(r.timestamp),
      offChainURI:            r.offChainURI,
    };
  }

  /** Returns all logHashes anchored for a drone, oldest first. */
  async getFlightsByDrone(droneId: string): Promise<string[]> {
    return await this.contract['getFlightsByDrone'](droneId);
  }

  /** Returns total flights anchored across all drones. */
  async getTotalFlights(): Promise<number> {
    const count = await this.contract['totalFlightsAnchored']();
    return Number(count);
  }

  /** Verifies the full hash chain for a drone on-chain. Returns true if valid. */
  async verifyFullChain(droneId: string): Promise<boolean> {
    // Use staticCall to read result without sending a real transaction
    return await this.contract['verifyFullChain'].staticCall(droneId);
  }
}
