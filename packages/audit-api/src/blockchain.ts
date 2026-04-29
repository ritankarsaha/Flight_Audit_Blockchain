import { ethers, NonceManager } from 'ethers';
import { FlightLogRegistryClient } from '@ds-blockchain/chain-anchor';
import { config } from './config';

let _provider:    ethers.JsonRpcProvider | null = null;
let _nonceMgr:    NonceManager | null = null;
let _client:      FlightLogRegistryClient | null = null;

export function getProvider(): ethers.JsonRpcProvider {
  if (!_provider) {
    _provider = new ethers.JsonRpcProvider(config.rpcUrl);
  }
  return _provider;
}

export function getWallet(): NonceManager {
  if (!_nonceMgr) {
    if (!config.deployerPrivateKey) {
      throw new Error('DEPLOYER_PRIVATE_KEY not set');
    }
    _nonceMgr = new NonceManager(new ethers.Wallet(config.deployerPrivateKey, getProvider()));
  }
  return _nonceMgr;
}

export function getRegistryClient(): FlightLogRegistryClient {
  if (!_client) {
    if (!config.contractAddress || config.contractAddress === '0x0000000000000000000000000000000000000000') {
      throw new Error('CONTRACT_ADDRESS not configured — deploy the contract first');
    }
    _client = new FlightLogRegistryClient(config.contractAddress, getWallet());
  }
  return _client;
}

/** Reset singletons (used in tests to inject mock clients) */
export function _resetForTesting(client?: FlightLogRegistryClient) {
  _provider = null;
  _nonceMgr = null;
  _client   = client ?? null;
}
