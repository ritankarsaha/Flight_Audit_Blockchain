import { ethers, NonceManager } from 'ethers';
import { join } from 'path';
import type { AddressInfo } from 'net';
import type { Server }      from 'http';
import { createApp }        from '../../src/app';
import { _resetForTesting } from '../../src/blockchain';
import { FlightLogRegistryClient } from '@ds-blockchain/chain-anchor';

// Hardhat artifacts
import ARTIFACT from '../../../../contracts/artifacts/contracts/FlightLogRegistry.sol/FlightLogRegistry.json';

export const FIXTURES_DIR = join(__dirname, '../../../hash-signer/fixtures');

const HARDHAT_DEFAULT_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

/**
 * Connects to the Hardhat node, deploys the contract, starts the Express server.
 * Uses a single NonceManager to avoid nonce conflicts between deployment and server txs.
 */
export async function setupE2E(): Promise<{
  server: Server;
  baseUrl: string;
  provider: ethers.JsonRpcProvider;
}> {
  const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
  await provider.ready;

  // One shared nonce manager for all transactions in this test run
  const nonceMgr = new NonceManager(new ethers.Wallet(HARDHAT_DEFAULT_KEY, provider));

  // Deploy contract using the nonce manager (uses nonce 0)
  const factory  = new ethers.ContractFactory(ARTIFACT.abi, ARTIFACT.bytecode, nonceMgr);
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  const contractAddress = await contract.getAddress();

  // Reuse the SAME nonce manager for all server-side transactions
  const client = new FlightLogRegistryClient(contractAddress, nonceMgr);
  _resetForTesting(client);

  process.env['IPFS_MOCK'] = 'true';

  const app    = createApp();
  const server = app.listen(0); // random available port
  const port   = (server.address() as AddressInfo).port;
  const baseUrl = `http://localhost:${port}`;

  console.log(`E2E server at ${baseUrl}, contract at ${contractAddress}`);

  return { server, baseUrl, provider };
}

/** Stops the server and clears blockchain singleton */
export function stopServer(server: Server) {
  server.close();
  _resetForTesting();
}

// Legacy exports for backward compat (unused internally)
export async function startLocalChain() {
  const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
  await provider.ready;
  return provider;
}

export async function deployContract(provider: ethers.JsonRpcProvider): Promise<string> {
  const deployer = new NonceManager(new ethers.Wallet(HARDHAT_DEFAULT_KEY, provider));
  const factory  = new ethers.ContractFactory(ARTIFACT.abi, ARTIFACT.bytecode, deployer);
  const contract = await factory.deploy();
  await contract.waitForDeployment();
  return await contract.getAddress();
}

export function startServer(contractAddress: string, provider: ethers.JsonRpcProvider) {
  const signer = new NonceManager(new ethers.Wallet(HARDHAT_DEFAULT_KEY, provider));
  const client = new FlightLogRegistryClient(contractAddress, signer);
  _resetForTesting(client);
  process.env['IPFS_MOCK'] = 'true';
  const app    = createApp();
  const server = app.listen(0);
  const port   = (server.address() as AddressInfo).port;
  return { server, baseUrl: `http://localhost:${port}` };
}
